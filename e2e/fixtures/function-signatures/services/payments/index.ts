export interface PaymentsConfig<T = unknown> {
  apiKey: string;
  client: T;
}
export interface PaymentsService<T = unknown> {
  client: T;
  charge(): Promise<void>;
}
export interface PaymentsLogger {
  info(message: string): void;
}
export function createPaymentsService(
  config: PaymentsConfig<string>,
  logger: PaymentsLogger,
  timeoutMs: number
): PaymentsService<string> {
  logger.info(`payments timeout: ${timeoutMs}`);
  return { client: config.client, charge: async () => {} };
}
export async function configurePaymentsService(
  config: PaymentsConfig & {
    dryRun?: boolean;
  }
): Promise<
  PaymentsService |
  null
> {
  if (config.dryRun) {
    return null;
  }
  return null;
}
