// Scheduled only. No incoming HTTP route, configurable target or Vercel credentials.
const endpoint = "https://api.github.com/repos/JorgeHCamara/FootballSimulator/actions/workflows/uat-season-import.yml/dispatches";
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function dispatch(token, request = fetch, wait = sleep) {
  if (!token) throw new Error("Missing UAT_DISPATCH_TOKEN");
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await wait(attempt * 5000);
    let response;
    try {
      response = await request(endpoint, {
        method: "POST", redirect: "manual", signal: AbortSignal.timeout(10000),
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          "User-Agent": "FootSimu-UAT-scheduler",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        body: JSON.stringify({ ref: "main", inputs: { dry_run: false } }),
      });
    } catch {
      if (attempt === 2) throw new Error("GitHub UAT dispatch unreachable");
      continue;
    }
    if (response.ok) return;
    if (attempt === 2 || (response.status !== 429 && response.status < 500))
      throw new Error("GitHub UAT dispatch returned " + response.status);
  }
}

export default {
  async scheduled(_controller, env) {
    await dispatch(env.UAT_DISPATCH_TOKEN);
  },
};
