class Worker {
  client = {
    connect() {},
  };

  validate() {}

  run(options: unknown) {
    this.validate();
    this.client.connect();
    client?.send("email", options, callback);
    other.notify?.("done");
  }
}
