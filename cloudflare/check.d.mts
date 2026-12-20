export function checkDeployment(
  env: NodeJS.ProcessEnv,
  send?: typeof fetch,
  probeLocal?: boolean,
): Promise<boolean>;
