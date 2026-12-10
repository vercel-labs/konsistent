export class Adapter {
  connect = (): void => {};

  send(message: number): void {}
}

class InternalHelper {
  legacy(): void {}
}
