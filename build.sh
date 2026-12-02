set -e
rm -rf _athar
git clone --depth 1 https://github.com/m71197753/athar.git _athar
HERE=$(pwd)
cd _athar
npx --yes pnpm@10 install --frozen-lockfile --config.strict-dep-builds=false
(cd artifacts/athar-students && PORT=3000 BASE_PATH=/ NODE_ENV=production npx --yes pnpm@10 run build)
mkdir -p "$HERE/public"
cp -r artifacts/athar-students/dist/public/. "$HERE/public/"
node "$HERE/bundle-api.mjs" "$PWD" "$HERE/api/index.mjs"
cd "$HERE"
ls -la public | head -5
ls -la api
