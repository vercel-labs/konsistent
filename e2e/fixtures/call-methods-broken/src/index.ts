function run(options: unknown) {
  validate();
  this.client.connect();
  client.send("sms", options);
  console.log("debug");
}
