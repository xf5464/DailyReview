const CRON = "17 1,4,7,10,13,16,19,22 * * *";

const NGA_DAILY_CRON = "27 1,7,13,19 * * *";
const NGA_RESUME_CRON = "17,47 * * * *";

export async function dispatchCollection(env) {
  const response = await fetch(
    "https://api.github.com/repos/xf5464/DailyReview/actions/workflows/collect-dailyreview.yml/dispatches",
    {
      method: "POST",
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${env.GITHUB_TOKEN}`,
        "content-type": "application/json",
        "user-agent": "dailyreview-cron",
      },
      body: JSON.stringify({ ref: "main" }),
    }
  );
  if (!response.ok) throw new Error("Collection dispatch failed: HTTP " + response.status);
}

export async function dispatchNga(env, resumeOnly = true) {
  const response = await fetch(
    "https://api.github.com/repos/xf5464/DailyReview/actions/workflows/refresh-nga-daily.yml/dispatches",
    {
      method: "POST",
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${env.GITHUB_TOKEN}`,
        "content-type": "application/json",
        "user-agent": "dailyreview-cron",
      },
      body: JSON.stringify({ ref: "main", inputs: { backfill_resume: resumeOnly } }),
    }
  );
  if (!response.ok) throw new Error("NGA dispatch failed: HTTP " + response.status);
}

export default {
  async scheduled(event, env, ctx) {
    if (event.cron === CRON) ctx.waitUntil(dispatchCollection(env));
    if (event.cron === NGA_DAILY_CRON) ctx.waitUntil(dispatchNga(env, false));
    if (event.cron === NGA_RESUME_CRON) ctx.waitUntil(dispatchNga(env, true));
  },
  async fetch() {
    return Response.json({
      service: "DailyReview Cron",
      status: "ok",
      collectionCron: CRON,
      ngaDailyCron: NGA_DAILY_CRON,
      ngaResumeCron: NGA_RESUME_CRON,
      timezone: "UTC",
      beijingTimes: ["06:17", "09:17", "12:17", "15:17", "18:17", "21:17", "00:17", "03:17"],
    });
  },
};
