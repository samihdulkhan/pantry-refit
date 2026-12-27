type Rule = { allow: boolean; pattern: string };

/** Matches a robots.txt path, where * means anything and a final $ means the end. */
function matches(pattern: string, path: string) {
  const toEnd = pattern.endsWith("$");
  const parts = (toEnd ? pattern.slice(0, -1) : pattern).split("*");
  const last = parts.length - 1;
  if (!path.startsWith(parts[0])) return false;
  if (toEnd && last === 0) return path === parts[0];
  let position = parts[0].length;
  for (let index = 1; index <= last; index++) {
    if (toEnd && index === last) return path.length - parts[index].length >= position && path.endsWith(parts[index]);
    const found = path.indexOf(parts[index], position);
    if (found === -1) return false;
    position = found + parts[index].length;
  }
  return true;
}

/** Whether robots.txt lets the named app open a path. The longest matching rule wins. */
export function robotsAllows(robotsText: string, appName: string, path: string) {
  const app = appName.toLowerCase();
  const rules = { app: [] as Rule[], everyone: [] as Rule[] };
  let namesApp = false;
  let agents: string[] = [];
  let readingAgents = false;

  for (const line of robotsText.split(/\r\n|\r|\n/)) {
    const [content] = line.split("#", 1);
    const colon = content.indexOf(":");
    if (colon === -1) continue;
    const key = content.slice(0, colon).trim().toLowerCase();
    const value = content.slice(colon + 1).trim();
    if (key === "user-agent") {
      if (!readingAgents) agents = [];
      agents.push(value.toLowerCase());
      readingAgents = true;
      if (value.toLowerCase() === app) namesApp = true;
    } else if (key === "allow" || key === "disallow") {
      readingAgents = false;
      if (value === "") continue;
      const rule = { allow: key === "allow", pattern: value };
      if (agents.includes(app)) rules.app.push(rule);
      if (agents.includes("*")) rules.everyone.push(rule);
    }
  }

  let best: Rule | undefined;
  for (const rule of namesApp ? rules.app : rules.everyone) {
    if (!matches(rule.pattern, path)) continue;
    const longer = !best || rule.pattern.length > best.pattern.length;
    if (longer || (rule.pattern.length === best?.pattern.length && rule.allow)) best = rule;
  }
  return best?.allow ?? true;
}
