const result = Bun.spawnSync(["git", "tag", "--list", "v*"], {stdout: "pipe", stderr: "pipe"});
if (result.exitCode !== 0)
{
    console.error(result.stderr.toString());
    process.exit(1);
}

const versions: [number, number, number][] = [];
for (const tag of result.stdout.toString().split(/\r?\n/))
{
    const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(tag.trim());
    if (match)
    {
        versions.push([Number(match[1]), Number(match[2]), Number(match[3])]);
    }
}

versions.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);

if (versions.length === 0)
{
    console.log("v1.0.0");
    process.exit(0);
}

let [major, minor, patch] = versions[versions.length - 1]!;
patch++;
if (patch > 9)
{
    patch = 0;
    minor++;
}
if (minor > 9)
{
    minor = 0;
    major++;
}

console.log(`v${major}.${minor}.${patch}`);
