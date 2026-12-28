#!/usr/bin/env bash
# End-to-end check of a built image: empty volume, sign-up, save, isolation, container replacement.
# Usage: bash scripts/smoke-test.sh <image>
set -euo pipefail

image="${1:?Usage: smoke-test.sh <image>}"
name="pmw-smoke-$$"
base=""

cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; docker volume rm "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT
fail() { echo "FAIL: $1" >&2; docker logs "$name" >&2 || true; exit 1; }
json() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const v=eval("(o)=>o."+process.argv[1])(JSON.parse(s));if(v===undefined)process.exit(1);console.log(v)})' "$1"; }

start() {
  docker run -d --name "$name" -p 127.0.0.1::8080 -v "$name:/data" "$@" "$image" >/dev/null
  base="http://$(docker port "$name" 8080/tcp | head -1)"
  for _ in $(seq 30); do curl -fsS "$base/api/health" >/dev/null 2>&1 && return; sleep 1; done
  fail "the container did not become healthy"
}

signup() {
  local body="{\"email\":\"$1\",\"password\":\"smoke-test-pass\",\"passwordConfirm\":\"smoke-test-pass\",\"identity\":\"$1\"}"
  curl -fsS -H 'Content-Type: application/json' -d "$body" "$base/api/collections/users/records" >/dev/null
  login "$1"
}
login() {
  curl -fsS -H 'Content-Type: application/json' -d "{\"identity\":\"$1\",\"password\":\"smoke-test-pass\"}" \
    "$base/api/collections/users/auth-with-password"
}
plan_count() { curl -fsS -H "Authorization: $1" "$base/api/collections/plans/records" | json totalItems; }

start
curl -fsS "$base/" | grep -q '<div id="root">' || fail "the web app is not served"
curl -fsS "$base/_/" >/dev/null || fail "the admin dashboard is not served"
curl -fsS "$base/api/plotmywealth/server" | grep -q '"mail":false' || fail "the server page does not say whether email is set up"
echo "ok: starts on an empty volume and serves the app, API and dashboard"

auth="$(signup one@example.com)"; token="$(json token <<<"$auth")"; id="$(json record.id <<<"$auth")"
curl -fsS -H "Authorization: $token" -H 'Content-Type: application/json' \
  -d "{\"name\":\"Smoke plan\",\"settings\":{\"currentAge\":40},\"accounts\":[],\"versions\":[{\"id\":\"v1\"}],\"user\":\"$id\"}" \
  "$base/api/collections/plans/records" >/dev/null
[ "$(plan_count "$token")" = 1 ] || fail "the plan was not saved"
curl -fsS -H "Authorization: $token" "$base/api/collections/plans/records" | grep -q '"versions":\[{"id":"v1"}\]' || fail "the versions of a plan are not saved"
echo "ok: sign-up, login and saving a plan"

other="$(signup two@example.com | json token)"
[ "$(plan_count "$other")" = 0 ] || fail "one user can see another user's plan"
[ "$(plan_count "")" = 0 ] || fail "an anonymous visitor can see a plan"
echo "ok: plans are private to their owner"

docker rm -f "$name" >/dev/null
start
token="$(login one@example.com | json token)"
[ "$(plan_count "$token")" = 1 ] || fail "data did not survive replacing the container"
echo "ok: accounts and plans survive replacing the container"

logged() { [[ "$(docker logs "$name" 2>&1)" == *"$1"* ]]; }
admin_login() {
  curl -fsS -H 'Content-Type: application/json' -d "{\"identity\":\"admin@example.com\",\"password\":\"$1\"}" \
    "$base/api/collections/_superusers/auth-with-password" >/dev/null 2>&1
}
docker rm -f "$name" >/dev/null
start -e PB_ADMIN_EMAIL=admin@example.com
logged "Admin login NOT created" || fail "a half-filled admin login is not reported"
docker rm -f "$name" >/dev/null
start -e PB_ADMIN_EMAIL=admin@example.com -e PB_ADMIN_PASSWORD=first-password
admin_login first-password || fail "the admin login was not created"
docker rm -f "$name" >/dev/null
start -e PB_ADMIN_EMAIL=admin@example.com -e PB_ADMIN_PASSWORD=second-password
admin_login first-password || fail "the existing admin password was changed"
! admin_login second-password || fail "the existing admin password was overwritten"
! logged second-password || fail "the admin password is in the log"
echo "ok: admin login is created once and never overwritten"
