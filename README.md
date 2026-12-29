<p align="center"><img src="unraid/logo.png" alt="Plot My Wealth logo" width="112"></p>

# Plot My Wealth

See how long your money lasts, from five short sentences about you. Plot My Wealth tests your plan against 5,000 future scenarios built from real markets since 1900 and tells you in how many of them the money lasts, and what would help most.

**[Try it at plotmywealth.com](https://plotmywealth.com)** with your own numbers. There is no account, and your numbers never leave your browser: they are gone when you close the tab.

![The answer for an example couple: their money lasts to 95 in about 9 of 10 scenarios, with a chart of their savings by age](docs/images/home.png)

> For education only. The results are simplified estimates, not financial, tax or investment advice.

## Two ways to use it

| | [plotmywealth.com](https://plotmywealth.com) | Your own copy |
| --- | --- | --- |
| **Set up** | Nothing. Open it and type | One container on your own server |
| **Account** | None | Optional, on your server only |
| **Where your numbers are** | Only in your browser tab. The page tells the browser to block sending data anywhere | In the browser tab, or in the database on your server once you sign in and save |
| **When they go** | When you close the tab | When you delete them. Without signing in, when you close the tab |

On both you can download a plan as a file and open it again later. If you add the site to a phone's home screen, the plan stays on the phone for up to 30 minutes after you leave, so a phone call doesn't wipe it. Your choice of theme stays in the browser. Some browsers can bring back a tab you just closed, so on a shared computer use **Erase now** in the settings.

## Two examples

The people are invented. The results are what the app showed in December 2026, with its own guesses for returns, inflation and Social Security left as they were. State tax and health coverage before 65 weren't added, and both would lower the result. Yours will differ. The pictures are from before December 29, 2026, when the test used random markets, so their figures differ from the text.

### Maya and Leo, 45 and 43

They earn $150,000 a year, spend $7,000 a month and have saved $320,000, mostly in 401(k)s and IRAs. They'd like to stop work when Maya is 62.

**Their money lasts to 95 in 95 of 100 scenarios.** The middle scenario has $1.5 million when they stop. The app also shows what would help most:

| Change | Scenarios out of 100 that last |
| --- | --- |
| Work until 64 | 95 to 99 |
| Spend $4,000 less a year | 95 to 98 |
| Claim Social Security at 70 | 95 to 97 |

What if they retire into bad markets, with ten years like 1965 to 1974? Then it lasts in 87 of 100:

![What if: retiring into markets like 1965, with sliders for retirement age, spending and Social Security](docs/images/bad-markets.png)

### Sam, 52, planning alone

Sam earns $90,000 a year, spends $4,500 a month, has saved $260,000 and hopes to stop at 63.

**The money lasts to 95 in only 66 of 100 scenarios.** Two more years of work make the biggest difference:

| Change | Scenarios out of 100 that last |
| --- | --- |
| Work until 65 | 66 to 88 |
| Spend $2,500 less a year | 66 to 82 |
| Claim Social Security at 70 | 66 to 76 |

<p>
  <img src="docs/images/phone-questions.png" alt="Sam's plan in five sentences, on a phone" width="300">
  <img src="docs/images/phone-answer.png" alt="Sam's answer on a phone: the money lasts in about half of all scenarios" width="300">
</p>

## What you can do with it

- **Get an answer first**, then check the guesses behind it and make them yours
- **Fill in the plan:** accounts, income, spending, property and debts
- **Follow the money** year by year, with US federal and payroll tax by the 2027 rules
- **Test it** against thousands of future scenarios and every start in real market history
- **Try changes** with sliders and switches, and compare versions side by side
- **Use it anywhere:** on a phone or a computer, with light and dark themes

## Run your own copy

One container holds the app, the login system and the database:

```bash
docker run -d \
  --name plotmywealth \
  -p 8095:8080 \
  -v plotmywealth-data:/data \
  --restart unless-stopped \
  ghcr.io/arunsharma7/plotmywealth:latest
```

Open `http://localhost:8095`, answer five short questions, and save the plan with an account when you like it.

**[Step-by-step guide](docs/03-self-hosting-unraid.md)** for Unraid, Docker Compose, the admin login, updates, backups and reverse proxies.

## Develop

You need Node.js 22 and Docker.

```bash
npm install
docker compose up --build -d   # PocketBase for the dev server, on port 8095
npm run dev
```

The dev server sends `/api` requests to `http://127.0.0.1:8095`. To use another PocketBase, set `VITE_POCKETBASE_URL` in a git-ignored `.env.local` file.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `bash scripts/check.sh` | Type check, unit tests, lint and production build |
| `docker build -t plotmywealth:test .` | Builds the image |
| `npm run build:public` | Static files for a public site without accounts, in `dist-public`. See [Public site](docs/04-public-site.md) |
| `bash scripts/smoke-test.sh plotmywealth:test` | Tests the image: fresh start, sign-up, save, privacy, container replacement |

Built with React, TypeScript, Vite and [PocketBase](https://pocketbase.io). Charts are plain SVG with no charting library.

- [Architecture](docs/01-architecture.md)
- [Design system](docs/02-design-system.md)
- [Public site without accounts](docs/04-public-site.md)
- [Contributor and agent notes](AGENTS.md)

## Contribute

Ideas, problems and pull requests are welcome.

- **Found a problem?** Open an issue and say what you did and what you saw. Use invented numbers, never your real ones.
- **Want to change something?** Fork the repository, make a branch, and run `bash scripts/check.sh` before you open a pull request. For a bigger change, open an issue first so we can agree on it.
- **Tax and benefit figures** need the link to the official page they come from.

[AGENTS.md](AGENTS.md) has the rules of the code. The maintainer reviews and merges every pull request, and your work comes under this project's license.

## License

Copyright (C) 2026 Arun Sharma

Plot My Wealth is free software under the [GNU Affero General Public License, version 3](LICENSE) (`AGPL-3.0-only`). It comes with no warranty. If you run a changed version that others use over a network, you have to offer them its source code: point `SOURCE_URL` in `src/brand.ts` to it, and the app shows the link.

The fonts are under the [SIL Open Font License](public/fonts/OFL.txt). The licenses of the packages in the app are in `licenses.md` beside the built files.

---

Generated by Claude Code with help from Human ;)
