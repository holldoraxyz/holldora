import { createHash } from "node:crypto";
import bytecode from "@/lib/contracts/bytecode.json";

/** sha256 of the compiled HolldoraLedger creation code (server only): compared on /evidence, /deploy and by verify-deployment. */
export const CREATION_BYTES = (bytecode.HolldoraLedger.length - 2) / 2;
export const CREATION_SHA256 = "0x" + createHash("sha256").update(Buffer.from(bytecode.HolldoraLedger.slice(2), "hex")).digest("hex");
