// Run both the config UI and the Discord bot in a single process.
// Railway can set PORT for the UI; the bot reads .env for DISCORD_TOKEN, etc.
require('dotenv/config');
require('./config-server');
require('./index');
