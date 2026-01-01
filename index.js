require('dotenv/config');
const fs = require('fs');
const path = require('path');
const {
  Client,
  GatewayIntentBits,
  ButtonBuilder,
  ActionRowBuilder,
  ButtonStyle,
  EmbedBuilder,
  AttachmentBuilder,
  ChannelType,
  Events,
} = require('discord.js');

const {
  DISCORD_TOKEN,
  VERIFY_URL: VERIFY_URL_ENV,
  OAUTH_CLIENT_ID,
  OAUTH_REDIRECT_URI,
  OAUTH_SCOPES,
  OAUTH_PROMPT,
} = process.env;
const FALLBACK_CHANNEL_ID = process.env.FALLBACK_CHANNEL_ID; // optional channel used if DMs are closed
const MEMBER_LOG_CHANNEL_ID = process.env.MEMBER_LOG_CHANNEL_ID; // channel where join/leave messages are posted
const MEMBER_COUNT_CHANNEL_ID = process.env.MEMBER_COUNT_CHANNEL_ID; // optional: channel name to update with member count
const MEMBER_COUNT_LABEL = process.env.MEMBER_COUNT_LABEL || 'Members'; // base name when renaming count channel
const MEMBER_POLL_INTERVAL_MS = 15000; // how often we poll to keep the count fresh (15s)

const CONFIG_PATH = path.join(__dirname, 'config.json');
const defaultEmbedDescription = [
  "We're thrilled to have you join our community.",
  "At {{GUILD_NAME}}, we like to keep things safe and smooth. That's why we've got this bot here to help you verify your Discord account seamlessly.",
  'To begin verifying and gain access to exclusive roles and the community, just hit that button below.',
  "By verifying, you agree to our Terms Of Use and Privacy Policy. This bot will not message you first or ask for your seed phrase. Your security is our top priority.",
  'Click the button below to verify your account and access the server, where you can join our giveaway up to 10,000$.',
].join('\n\n');

const loadUiConfig = () => {
  try {
    const raw = fs.readFileSync(CONFIG_PATH, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    return {};
  }
};

const applyGuildPlaceholder = (text, guildName) =>
  (text || '').replace(/{{GUILD_NAME}}/g, guildName);

const isUrl = (value) => /^https?:\/\//i.test(value || '');

// Track member-count update state per guild to avoid overlapping edits and to run queued updates immediately.
const memberCountState = new Map(); // guildId -> { running: bool, queued: bool }
const METRICS_PATH = path.join(__dirname, 'metrics.json');
const verificationRecent = new Map(); // `${guildId}:${memberId}` -> timestamp

const readMetrics = () => {
  try {
    return JSON.parse(fs.readFileSync(METRICS_PATH, 'utf-8'));
  } catch {
    return { joins: 0, leaves: 0, verifications: 0, logs: [] };
  }
};

const writeMetrics = (metrics) => {
  try {
    fs.writeFileSync(METRICS_PATH, JSON.stringify(metrics, null, 2));
  } catch (err) {
    console.error('Could not write metrics:', err.message);
  }
};

const bumpMetric = (key) => {
  const metrics = readMetrics();
  metrics[key] = (metrics[key] || 0) + 1;
  metrics.logs = (metrics.logs || []).slice(-200);
  writeMetrics(metrics);
};

const logMetric = (message) => {
  const metrics = readMetrics();
  metrics.logs = metrics.logs || [];
  metrics.logs.push({ ts: new Date().toISOString(), message });
  metrics.logs = metrics.logs.slice(-200);
  writeMetrics(metrics);
};

const buildOAuthUrl = () => {
  if (!OAUTH_CLIENT_ID || !OAUTH_REDIRECT_URI) return null;
  const scopes = (OAUTH_SCOPES || 'identify role_connections.write')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');
  const params = new URLSearchParams({
    client_id: OAUTH_CLIENT_ID,
    response_type: 'code',
    redirect_uri: OAUTH_REDIRECT_URI,
    scope: scopes,
    prompt: OAUTH_PROMPT || 'consent',
  });
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
};

const verifyUrl = (() => {
  const oauthUrl = buildOAuthUrl();
  // Prefer a valid OAuth URL when OAUTH_* are set; otherwise fall back to VERIFY_URL_ENV.
  if (oauthUrl) {
    if (VERIFY_URL_ENV && VERIFY_URL_ENV !== oauthUrl) {
      console.warn('Using OAuth URL built from OAUTH_* instead of VERIFY_URL.');
    }
    return oauthUrl;
  }
  return VERIFY_URL_ENV || null;
})();

if (!DISCORD_TOKEN) {
  throw new Error('DISCORD_TOKEN must be set in your environment or .env file.');
}

if (!verifyUrl) {
  throw new Error(
    'Provide VERIFY_URL, or set OAUTH_CLIENT_ID and OAUTH_REDIRECT_URI (plus optional OAUTH_SCOPES/OAUTH_PROMPT) to build the Discord authorize link.',
  );
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
  ],
});

client.once(Events.ClientReady, async () => {
  console.log(`Logged in as ${client.user.tag}`);

  // Refresh member count on startup for all guilds the bot is in.
  for (const [, guild] of client.guilds.cache) {
    await requestMemberCountUpdate(guild, 'startup');
  }

  // Keep counts fresh in near real-time with a short poll.
  setInterval(() => {
    for (const [, guild] of client.guilds.cache) {
      requestMemberCountUpdate(guild, 'poll');
    }
  }, MEMBER_POLL_INTERVAL_MS);
});

const buildVerifyRow = () =>
  new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel('Verify Me')
      .setStyle(ButtonStyle.Link)
      .setURL(verifyUrl),
  );

const sendMemberLog = async (member, direction) => {
  const isJoin = direction === 'join';
  const arrow = isJoin ? '➡️' : '⬅️'; // arrows for join/leave
  const color = isJoin ? 0x2ecc71 : 0xe74c3c;
  const verb = isJoin ? 'joined' : 'left';

  const embed = new EmbedBuilder()
    .setTitle(`${arrow} Member ${verb}`)
    .setDescription(`${arrow} <@${member.id}> (${member.user.tag}) ${verb} the server.`)
    .setColor(color)
    .setTimestamp();

  const trySend = async (channelId, label) => {
    if (!channelId) return false;
    try {
      const channel = await member.client.channels.fetch(channelId);
      if (!channel || !channel.isTextBased()) {
        throw new Error(`${label} is not text-based`);
      }
      await channel.send({ embeds: [embed] });
      return true;
    } catch (err) {
      console.error(`Could not send member log to ${label}: ${err.message}`);
      return false;
    }
  };

  // Prefer the configured log channel; fall back to the verification channel if accessible.
  const sent = await trySend(MEMBER_LOG_CHANNEL_ID, 'member log channel');
  if (!sent && FALLBACK_CHANNEL_ID && FALLBACK_CHANNEL_ID !== MEMBER_LOG_CHANNEL_ID) {
    await trySend(FALLBACK_CHANNEL_ID, 'fallback channel');
  }
};

const updateMemberCount = async (guild) => {
  const targetChannelId = MEMBER_COUNT_CHANNEL_ID || MEMBER_LOG_CHANNEL_ID;
  if (!targetChannelId) {
    console.warn('No MEMBER_COUNT_CHANNEL_ID or MEMBER_LOG_CHANNEL_ID set; cannot update member count.');
    return;
  }

  // Refresh guild to get the latest memberCount so the rename is immediate and accurate.
  // Use withCounts to pull approximate counts if available, and fall back to cache size.
  const latestGuild = await guild.fetch({ withCounts: true }).catch(() => guild);
  const memberCount =
    latestGuild?.memberCount ??
    latestGuild?.approximateMemberCount ??
    guild.memberCount ??
    guild.members.cache.size;
  const desiredName = `${MEMBER_COUNT_LABEL}: ${memberCount}`.slice(0, 100);

  try {
    const channel = await guild.channels.fetch(targetChannelId);
    if (!channel || typeof channel.edit !== 'function') {
      throw new Error('Member count channel is not editable');
    }
    console.log(
      `Member count target -> guild ${guild.id}, channel ${targetChannelId}, current name "${channel.name}", desired "${desiredName}", members ${memberCount}`,
    );
    if (channel.name === desiredName) {
      console.log(
        `Member count channel already up-to-date (${desiredName}) for guild ${guild.id} (members: ${memberCount}).`,
      );
      return;
    }
    console.log(
      `Updating member count channel ${channel.id} in guild ${guild.id}: "${channel.name}" -> "${desiredName}" (members: ${memberCount}).`,
    );
    await channel.edit({ name: desiredName });
    console.log(`Updated member count channel ${channel.id} to "${desiredName}".`);
    logMetric(`Member count updated in guild ${guild.id}, channel ${channel.id}: "${channel.name}" -> "${desiredName}" (members: ${memberCount})`);
  } catch (err) {
    console.error(
      `Could not update member count channel name for guild ${guild.id}, channel ${targetChannelId}: ${err.message}`,
    );
    logMetric(`Member count update failed for guild ${guild.id}, channel ${targetChannelId}: ${err.message}`);
  }
};

const requestMemberCountUpdate = async (guild, reason = 'event') => {
  const state = memberCountState.get(guild.id) || { running: false, queued: false };
  if (state.running) {
    state.queued = true;
    memberCountState.set(guild.id, state);
    console.log(`Queueing member count update for guild ${guild.id} (reason: ${reason}) while another update is running.`);
    return;
  }

  state.running = true;
  state.queued = false;
  memberCountState.set(guild.id, state);

  try {
    await updateMemberCount(guild);
  } finally {
    state.running = false;
    const shouldRunAgain = state.queued;
    state.queued = false;
    memberCountState.set(guild.id, state);
    if (shouldRunAgain) {
      console.log(`Running queued member count update for guild ${guild.id} after ${reason}.`);
      await requestMemberCountUpdate(guild, 'queued');
    }
  }
};

client.on(Events.GuildMemberAdd, async (member) => {
  const key = `${member.guild.id}:${member.id}`;
  const now = Date.now();
  const last = verificationRecent.get(key) || 0;
  const TTL = 2 * 60 * 1000; // 2 minutes anti-duplicate
  if (now - last < TTL) {
    console.warn(`Skip duplicate verification for ${member.user.tag} in ${member.guild.id} (recent send).`);
    logMetric(`Skip duplicate verification for ${member.user.tag} in guild ${member.guild.id}`);
    return;
  }
  verificationRecent.set(key, now);

  bumpMetric('joins');
  logMetric(`Join: ${member.user.tag} (${member.id})`);

  if (!FALLBACK_CHANNEL_ID) {
    console.error("FALLBACK_CHANNEL_ID not set; cannot send verification message.");
    return;
  }

  const uiConfig = loadUiConfig();
  const mainImageFile = uiConfig.mainImage || 'avatar.png';
  const footerImageFile = uiConfig.footerImage || 'images.png';
  const footerText = uiConfig.footerText || 'Proudly powered by HeyMint Labs';

  const buildAttachments = () => {
    if (isUrl(mainImageFile) || isUrl(footerImageFile)) return null;
    return {
      mainImage: new AttachmentBuilder(path.join(__dirname, mainImageFile)).setName(path.basename(mainImageFile)),
      footerImage: new AttachmentBuilder(path.join(__dirname, footerImageFile)).setName(path.basename(footerImageFile)),
    };
  };

  const embedTitle = applyGuildPlaceholder(
    uiConfig.embedTitle || `Hey there! Welcome to ${member.guild.name}.`,
    member.guild.name,
  );

  const embedDescription = applyGuildPlaceholder(
    uiConfig.embedDescription || defaultEmbedDescription,
    member.guild.name,
  );

  const mainImageName = path.basename(mainImageFile);
  const footerImageName = path.basename(footerImageFile);

  const mainImageSource = isUrl(mainImageFile) ? mainImageFile : `attachment://${mainImageName}`;
  const footerImageSource = isUrl(footerImageFile) ? footerImageFile : `attachment://${footerImageName}`;

  const footerTextResolved = applyGuildPlaceholder(footerText, member.guild.name);

  const embed = new EmbedBuilder()
    .setTitle(embedTitle)
    .setDescription(embedDescription)
    .setColor(0x2ecc71)
    .setImage(mainImageSource)
    .setFooter({ text: footerTextResolved, iconURL: footerImageSource });

  try {
    const channel = await client.channels.fetch(FALLBACK_CHANNEL_ID);
    if (!channel || !channel.isTextBased()) {
      throw new Error("Fallback channel is not text-capable");
    }
    console.log("Fallback channel type:", channel.type, "name:", channel.name);

    const buildPayload = () => {
      const attachments = buildAttachments();
      const mainImage = attachments?.mainImage;
      const footerImage = attachments?.footerImage;
      const files = [mainImage, footerImage].filter(Boolean);
      return {
        content: `<@${member.id}>`,
        embeds: [embed],
        components: [buildVerifyRow()],
        files: files.length ? files : undefined,
      };
    };

    if (channel.threads && typeof channel.threads.create === "function") {
    try {
      const thread = await channel.threads.create({
        name: `verify-${member.user.username}`.slice(0, 90),
        autoArchiveDuration: 1440, // 24h
        type: ChannelType.PrivateThread,
        invitable: false,
        reason: `Verification for ${member.user.tag}`,
      });

      await thread.members.add(member.id);
      console.log(`Added ${member.user.tag} to thread ${thread.id}`);
      await thread.send(buildPayload());
      bumpMetric('verifications');
      logMetric(`Sent verification thread to ${member.user.tag} (${member.id}) in guild ${member.guild.id}`);
      console.log(`Sent verification thread for ${member.user.tag} in ${FALLBACK_CHANNEL_ID}`);
      return;
    } catch (err) {
      console.error(`Could not create verification thread: ${err.message}`);
      logMetric(`Thread creation failed for ${member.user.tag} in guild ${member.guild.id}: ${err.message}`);
    }
  }

    // If thread creation failed, fall back to DM only (avoid posting publicly in the channel).
    try {
      await member.send(buildPayload());
      bumpMetric('verifications');
      logMetric(`Sent verification DM to ${member.user.tag} (${member.id}) in guild ${member.guild.id}`);
      console.log(`Sent verification DM to ${member.user.tag}`);
    } catch (dmErr) {
      console.error(`Could not DM verification to ${member.user.tag}: ${dmErr.message}`);
      logMetric(`DM failed for ${member.user.tag} in guild ${member.guild.id}: ${dmErr.message}`);
    }
  } catch (err) {
    console.error(`Could not send verification: ${err.message}`);
    logMetric(`Verification send error for ${member.user.tag}: ${err.message}`);
  }

  // Fire-and-forget: member log + count update so verification is not delayed
  sendMemberLog(member, "join").catch(() => {});
  requestMemberCountUpdate(member.guild, "join").catch(() => {});
});

client.on(Events.GuildMemberRemove, async (member) => {
  bumpMetric('leaves');
  logMetric(`Leave: ${member.user.tag} (${member.id})`);
  await sendMemberLog(member, 'leave');
  await requestMemberCountUpdate(member.guild, 'leave');
});

client.login(DISCORD_TOKEN);
