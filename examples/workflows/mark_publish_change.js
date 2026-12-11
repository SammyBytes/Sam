// Creates a deterministic change so the publish example has something to commit.
require("node:fs").writeFileSync(
  "sam-publish-example.txt",
  "created by the Sam publish example\n",
);
