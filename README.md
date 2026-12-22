# Print My Year

A GitHub Action that turns your GitHub contribution graph into an animated SVG for your profile README: a 3D printer that prints your year of work, layer by layer.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/StayPirate/print-my-year/print-my-year/dark.svg">
    <img alt="A 3D printer printing StayPirate's contribution calendar layer by layer" src="https://raw.githubusercontent.com/StayPirate/print-my-year/print-my-year/light.svg">
  </picture>
</p>

<p align="center"><sub>Real data of <a href="https://github.com/StayPirate">@StayPirate</a>, printed again every day by <a href=".github/workflows/print-my-year.yml">this workflow</a>.</sub></p>

## Put it on your profile

You need a [profile README](https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-github-profile/customizing-your-profile/managing-your-profile-readme): a public repository with the same name as your user.

**1.** In that repository, create the file `.github/workflows/print-my-year.yml` with this content. There is nothing to change, and no personal token to create.

```yaml
name: Print my year

on:
  schedule:
    - cron: "23 4 * * *" # every day
  workflow_dispatch: # a button in the Actions tab
  push: # as soon as you add or change this file
    paths: [.github/workflows/print-my-year.yml]

permissions:
  contents: write # to publish the images on the print-my-year branch

jobs:
  print:
    runs-on: ubuntu-latest
    steps:
      - uses: StayPirate/print-my-year@v1.0.0
        with:
          username: ${{ github.repository_owner }} # or any other GitHub user
```

**2.** Paste this into your `README.md`, with your user name in place of `YOUR_NAME`. The summary of the first run, in the Actions tab, shows the same snippet already filled in.

```html
<a href="https://github.com/StayPirate/print-my-year">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/YOUR_NAME/YOUR_NAME/print-my-year/dark.svg">
    <img alt="My contributions, printed by a 3D printer" src="https://raw.githubusercontent.com/YOUR_NAME/YOUR_NAME/print-my-year/light.svg">
  </picture>
</a>
```

The first run starts when you add the workflow and takes a few seconds.

## How to read the print

- **Every tile is a day.** The year is folded in two so that days stay readable on a phone: the older half is at the back, the recent one at the front. Weeks run left to right, and Sunday is the row farthest from you.
- **Taller and brighter means busier.** The levels are the ones of your GitHub calendar. The spools on the rack are the legend, from less to more.
- **The outlined tile is your busiest day.** The display names it when the print is done.

## Would it really print like this?

That is the idea. The calendar is sliced into five layers with one filament each, so the color changes with height, the way you would do it with a filament swap at a given layer. The nozzle primes a line, prints each layer in a serpentine, hops over the wide gaps and never prints in the air. Between two layers the plate drops and the head moves behind the print to change filament. At the end the head parks, and the plate is swapped for the next one. Busy years print faster, so that a loop never takes more than 50 seconds.

## Options

| Input | Default | Description |
| --- | --- | --- |
| `username` | owner of the repository | GitHub user whose contributions are printed. |
| `year` | last 12 months | A calendar year, for example `2025`. |
| `palette` | `green` | Filament colors: `green`, `ocean`, `magma` or `mono`. |
| `branch` | `print-my-year` | Branch that receives `light.svg` and `dark.svg`. Leave it empty to only write the files to disk. |
| `path` | `print-my-year` | Folder of the workspace where the files are written. |
| `token` | token of the workflow | See below. |

The outputs are `light` and `dark`, the paths of the two files, and `total`, the number of contributions.

## Good to know

- **Token.** The calendar is read from the GitHub GraphQL API at every run, with the token that GitHub Actions gives to each workflow. A personal token is not needed.
- **Private contributions** are counted if you [show them on your profile](https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-github-profile/managing-contribution-settings-on-your-profile/showing-your-private-contributions-and-achievements-on-your-profile). Only their number is ever read.
- **The branch** holds the two images and a single commit, replaced at every run, so your repository does not grow. The action refuses to overwrite the default branch, or a branch that holds anything else.
- **Reduced motion.** Visitors who ask their system for less motion see the finished print, still.
- **Self-contained.** The images have no scripts, no fonts and no external resources. Text is drawn as shapes.
- **Several prints.** To print more than one year, add a step for each and give each one its own `year` and `branch`.
- **Paused schedules.** GitHub disables the schedule of public repositories that see no activity for 60 days. It sends an email first, and one click in the Actions tab turns it back on.

## Development

There are no dependencies and no build step. You need Node.js 20 or later.

```bash
npm test
```

```bash
npm run preview
```

The second command renders sample years (typical, empty, almost empty, full and leap) to the `preview` folder. `scripts/browsers.js` checks an SVG in Chromium, Firefox and WebKit, and needs [Playwright](https://playwright.dev).

| File | Role |
| --- | --- |
| `src/calendar.js` | Reads the calendar from GitHub |
| `src/plan.js` | Slices it and plans every move of the head |
| `src/render.js` | Draws the printer and animates the plan |
| `src/publish.js` | Publishes the images to the branch |

## License

[MIT](LICENSE)
