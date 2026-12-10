export interface AuthConfig {
  apiKey: string;
}
export interface AuthService {
  authenticate(): Promise<void>;
}
export interface AuthLogger {
  info(message: string): void;
}
export function createAuthService(
  config: AuthConfig,
  logger: AuthLogger,
  retryCount: number
): AuthService {
  logger.info(`auth retries: ${retryCount}`);
  return { authenticate: async () => {} };
}
export async function configureAuthService(
  config: AuthConfig & {
    /* Formatting whitespace and comments should be ignored. */
    dryRun?: boolean;
  }
): Promise<
  AuthService |
  null
> {
  if (config.dryRun) {
    return null;
  }
  return { authenticate: async () => {} };
}
