interface SendOptions {
  retry?: boolean;
}

export class Adapter {
  static connect(): void {}

  async send(message: string, options: SendOptions): Promise<void> {}

  parse(input: string): string;
  parse(input: number): number;
  parse(input: string | number): string | number {
    return input;
  }
}

class InternalHelper {
  #validate(): boolean {
    return true;
  }

  format(value: string): string {
    return value;
  }
}
