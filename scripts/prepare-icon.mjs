import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const encodedPath = path.join(root, "icon.png.base64");
const outputPath = path.join(root, "icon.png");

if (!fs.existsSync(encodedPath)) {
  throw new Error("Missing icon.png.base64.");
}

const encoded = fs.readFileSync(encodedPath, "utf8").trim();
const png = Buffer.from(encoded, "base64");
const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

if (png.length < 100 || !png.subarray(0, 8).equals(signature)) {
  throw new Error("icon.png.base64 does not contain a valid PNG image.");
}

fs.writeFileSync(outputPath, png);
console.log("Generated TV-compatible icon.png (" + png.length + " bytes).");
