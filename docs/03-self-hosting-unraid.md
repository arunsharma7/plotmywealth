# Self-hosting with Docker (and Unraid)

Plot My Wealth is **one container on one port**. It holds the web app, the API and the database (PocketBase), so there is nothing else to install. The image runs on `amd64` and `arm64`, including Linux servers, NAS devices, Raspberry Pi (64-bit), Apple silicon, and Unraid.

| Address | What it is |
| --- | --- |
| `http://<server>:8095/` | The app |
| `http://<server>:8095/_/` | The PocketBase admin dashboard |

**To use the app you only need an account made in the app.** Each person creates their own login there, and plans are private to that login. You can also use it without signing in, and plans stay in the browser tab or download as `.json` files.

The dashboard has a separate **admin login**. It is optional, and is for backups, password resets and closing sign-ups. It can read everyone's plans, and it does not log in to the app. You choose it when you install, with two settings: `PB_ADMIN_EMAIL` and `PB_ADMIN_PASSWORD`.

## Install with Docker Compose (recommended)

Works on any Docker host with Compose:

```bash
mkdir plotmywealth && cd plotmywealth
curl -O https://raw.githubusercontent.com/arunsharma7/plotmywealth/main/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/arunsharma7/plotmywealth/main/.env.example
nano .env    # optional: set PB_ADMIN_EMAIL / PB_ADMIN_PASSWORD, or PUID / PGID (run `id` to see yours)
docker compose up -d --no-build
```

Create an empty `./data` directory beforehand if you want to control its owner explicitly. The Compose file defaults `PUID` and `PGID` to `1000` (common on Linux/Docker hosts).

## Install with `docker run`

Run one container on any Docker host using a named volume (or replace `plotmywealth-data` with a host folder path like `/srv/plotmywealth/data`). Leave out the two `PB_ADMIN` lines if you don't want an admin login yet:

```bash
docker run -d \
  --name plotmywealth \
  -p 8095:8080 \
  -v plotmywealth-data:/data \
  -e PB_ADMIN_EMAIL=you@example.com \
  -e PB_ADMIN_PASSWORD='choose-a-password' \
  --restart unless-stopped \
  ghcr.io/arunsharma7/plotmywealth:latest
```

Open `http://localhost:8095/` (or `http://<server>:8095/`), then continue with [First login](#first-login).

## Install on Unraid

Unraid runs the same image using its Docker template UI (`PUID=99`, `PGID=100` by default in the image).

1. Open **Docker** and click **Add Container**.
2. Fill in these fields. Switch on **Advanced View** (top right) to see Icon URL and WebUI.

   | Field | Value |
   | --- | --- |
   | Name | `plotmywealth` |
   | Repository | `ghcr.io/arunsharma7/plotmywealth:latest` |
   | Icon URL | `https://raw.githubusercontent.com/arunsharma7/plotmywealth/main/unraid/logo.png` |
   | WebUI | `http://[IP]:[PORT:8080]/` |
   | Network Type | `Bridge`, or your own custom network |

3. Click **Add another Path, Port, Variable, Label or Device** and add the port:

   | Field | Value |
   | --- | --- |
   | Config Type | `Port` |
   | Name | `Web port` |
   | Container Port | `8080` |
   | Host Port | `8095`, or any free port |
   | Connection Type | `TCP` |

4. Click it again and add the data folder. **Don't skip this one.** Without it, every update deletes all accounts and plans.

   | Field | Value |
   | --- | --- |
   | Config Type | `Path` |
   | Name | `Data` |
   | Container Path | `/data` |
   | Host Path | `/mnt/user/appdata/plotmywealth` |
   | Access Mode | `Read/Write` |

5. Optional: choose the admin login. Click it twice more and add these two variables:

   | Field | First variable | Second variable |
   | --- | --- | --- |
   | Config Type | `Variable` | `Variable` |
   | Name | `Admin email` | `Admin password` |
   | Key | `PB_ADMIN_EMAIL` | `PB_ADMIN_PASSWORD` |
   | Value | your email | a password of at least 8 characters |
   | Password Mask | `No` | `Yes` |

6. Click **Apply**, then open `http://<unraid-ip>:8095/`.
7. Continue with [First login](#first-login).

### Install from the Unraid template instead

The same settings are in [`unraid/plotmywealth.xml`](../unraid/plotmywealth.xml). In the Unraid terminal:

```bash
wget -O /boot/config/plugins/dockerMan/templates-user/my-plotmywealth.xml \
  https://raw.githubusercontent.com/arunsharma7/plotmywealth/main/unraid/plotmywealth.xml
```

Then go to **Docker → Add Container**, choose **plotmywealth** in the **Template** list, fill in the admin email and password if you want them, and click **Apply**.

## First login

1. **Create your app login.** In the app, choose **Sign in**, then **Create an account**, and enter an email and a password of at least 8 characters. No email is sent. You can also try the app first and save the plan later. It comes with you.
2. **Open the dashboard (optional).** Go to `http://<server>:8095/_/` and log in with the admin email and password you chose.
3. **Close sign-ups once everyone has a login.** Anyone who can open the app can otherwise create an account. In the dashboard, open **Collections → users → settings (gear) → API rules**, and choose **Set superusers only** at the **Create rule**. Then only the admin can create accounts.

### Forgotten app passwords

- **Without email (default):** open the dashboard, choose **users**, open the person's record, turn on **Change password**, type a new one and save. Their plans stay.
- **With email:** in the dashboard under **Settings → Mail settings**, turn on **Use SMTP mail server** and enter your mail provider's details. Under **Settings → Application**, set **Application name** to `Plot My Wealth`, because emails are signed with it and it starts as "Acme". Set **Application URL** to the address you open the app at, because the link in the email starts with it. The app then offers **Email me a link** by itself.

### Admin login: add, change or reset

- **Add it later:** set both variables and restart the container. They work until the first admin exists.
- **Change the password:** do it in the dashboard. The variables are ignored once an admin exists, so a restart never brings the old password back.
- **Remove the variables** after the first start if you like. Docker stores them in plain text, and the login keeps working without them.
- **Forgot the password:** run `docker exec -it plotmywealth sh` (or open your host's container **Console**), then enter:

  ```bash
  pocketbase superuser upsert you@example.com 'your-new-password' --dir=/data
  ```

- **Without the variables:** the container log shows a one-time setup link instead. Replace `http://0.0.0.0:8080` in it with your own address.

## Settings

Every setting is optional.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PUID`, `PGID` | `99`, `100` in image (Compose file: `1000`, `1000`) | User and group that own the files in `/data`. Match the folder owner on your host (run `id` on Linux/macOS); `99`/`100` suits Unraid. |
| `PB_ADMIN_EMAIL`, `PB_ADMIN_PASSWORD` | none | Create the admin login on start, if no admin exists yet. Set both. |

## Update

Your data is in `/data`, so updating replaces only the program. Take a backup first.

- **Compose:** `docker compose pull && docker compose up -d --no-build`
- **docker run:** `docker pull ghcr.io/arunsharma7/plotmywealth:latest`, then `docker rm -f plotmywealth` and the same `docker run` command as before.
- **Unraid:** **Docker → Check for Updates**, then **apply update** next to plotmywealth.

Database changes are applied when the new version starts.

## Back up and restore

Everything is in the folder mapped to `/data`.

- **Copy the folder:** stop the container, copy the folder mapped to `/data` (for example `./data`, or `/mnt/user/appdata/plotmywealth` on Unraid), then start it again. On Unraid, the Appdata Backup plugin can do this on a schedule. Don't copy a running database.
- **With a named Docker volume:** back up via the dashboard below, or archive the volume while the container is stopped.
- **From the dashboard, without stopping:** **Settings → Backups** creates a zip, now or on a schedule. It lands in `/data/backups`, so copy it to another disk.
- **One plan:** in the app, open **Your plans** and choose **Download as a file**.

To restore a copied folder, stop the container, put the copy back in place and start it. To restore a zip, use **Settings → Backups** in the dashboard.

Backups hold personal financial data, so store them somewhere private.

## Access from outside your network

- Put the app behind a reverse proxy with HTTPS (Nginx Proxy Manager, Caddy, Traefik) or use a VPN. Don't forward port `8095` directly to the internet, because logins would travel unencrypted.
- Send the whole host name to port `8095`. No separate rule is needed for the API.
- Block `/_/` from the internet at the proxy, and close sign-ups. The link in a password reset email opens under `/_/` too, so it then works only inside your network.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| Log says `/data is not mapped to the host` | Add the `/data` path, or the next update deletes your data. |
| Log says `/data is not writable` | Point the path at an empty folder, or set `PUID` and `PGID` to the folder's owner. |
| You look signed in, but saving fails with `Failed to create record` | Your browser remembers a login from an older database. Choose **Sign out** in the account menu, then sign in or sign up again. |
| Log says `Admin login NOT created` | The rest of the line gives the reason, such as a password under 8 characters. Fix it and restart. The app works meanwhile. |
| The setup link in the log starts with `http://0.0.0.0:8080` | Replace that part with your own address, such as `http://<server>:8095`. |
| On an iPhone, an empty strip stays under the menu | Close the app fully and open it again. If the strip is still there, add the app to the home screen again, because iOS keeps old settings with the icon. Save your plan first, by signing in or downloading it: deleting an icon also deletes a plan that is only on that phone. |
