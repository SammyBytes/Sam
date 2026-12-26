import { Bot } from "grammy";
import { summarize } from "./sam";
import { untilNext } from "./schedule";

function required(name: string): string {
  const value = Bun.env[name];
  if (!value) throw new Error(`Set ${name} in .env`);
  return value;
}

const bot = new Bot(required("TELEGRAM_BOT_TOKEN"), {
  client: { apiRoot: Bun.env.TELEGRAM_API_ROOT || "https://api.telegram.org" },
});
const chatId = Bun.env.TELEGRAM_CHAT_ID;
const sam = { url: Bun.env.SAM_URL || "http://127.0.0.1:8787", secret: required("SUMMARY_SECRET") };
const [owner, repo] = required("GITHUB_REPO").split("/");
if (!owner || !repo) throw new Error("GITHUB_REPO must be owner/name");

async function brief(key?: string): Promise<string> {
  try {
    return (await summarize(sam, owner!, repo!, key)).slice(0, 4096); // Telegram's limit
  } catch (error) {
    console.error(error);
    return "No pude preparar el resumen. Revisa la terminal de sam serve y la del bot.";
  }
}

// Anyone can find a bot. Until a chat is configured it only tells each one its number.
bot.use(async (ctx, next) => {
  if (!chatId) return void (await ctx.reply(`Pon TELEGRAM_CHAT_ID=${ctx.chat?.id} en .env y reinicia.`));
  if (String(ctx.chat?.id) === chatId) await next();
});

bot.command("start", (ctx) => ctx.reply("Listo. Usa /resumen."));

// Not awaited: a run takes minutes and the bot keeps answering meanwhile.
let running = false;
bot.command("resumen", async (ctx) => {
  if (running) return void (await ctx.reply("Ya estoy preparando uno."));
  running = true;
  await ctx.reply("Preparando el resumen…");
  void brief()
    .then((text) => ctx.reply(text))
    .catch(console.error)
    .finally(() => (running = false));
});

const dailyAt = Bun.env.DAILY_AT;
if (chatId && dailyAt) {
  const schedule = () =>
    setTimeout(async () => {
      schedule();
      const day = new Date().toLocaleDateString("sv");
      await bot.api.sendMessage(chatId, await brief(`daily-${day}`)).catch(console.error);
    }, untilNext(dailyAt, new Date()));
  schedule();
}

bot.catch((error) => console.error(error.error));
await bot.start({ onStart: (me) => console.log(`@${me.username} is listening`) });
