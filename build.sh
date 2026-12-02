set -e
rm -rf _athar
git clone --depth 1 https://github.com/m71197753/athar.git _athar
HERE=$(pwd)
cd _athar
npx --yes pnpm@10 install --frozen-lockfile --config.strict-dep-builds=false
(cd artifacts/athar-students && PORT=3000 BASE_PATH=/ NODE_ENV=production npx --yes pnpm@10 run build)
OUT="$HERE/.vercel/output"
rm -rf "$OUT"
mkdir -p "$OUT/static" "$OUT/functions/api.func"
cp -r artifacts/athar-students/dist/public/. "$OUT/static/"
node "$HERE/bundle-api.mjs" "$PWD" "$OUT/functions/api.func/index.mjs"
echo '{"runtime":"nodejs22.x","handler":"index.mjs","launcherType":"Nodejs","shouldAddHelpers":false,"maxDuration":30}' > "$OUT/functions/api.func/.vc-config.json"
echo '{"version":3,"routes":[{"src":"/api(/.*)?","dest":"/api"},{"handle":"filesystem"},{"src":"/(.*)","dest":"/index.html"}]}' > "$OUT/config.json"
cd "$HERE"
find .vercel/output -maxdepth 3 | head -20
