import { BlockchainIQClient } from "../src/client.js";

const catalog = await new BlockchainIQClient().catalog();
console.log(JSON.stringify(catalog, null, 2));
