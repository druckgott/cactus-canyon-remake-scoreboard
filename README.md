# Pin Stream _(cactus-canyon-remake-scoreboard)_

Live web scoreboard for the Cactus Canyon Remake, read straight from the pinball machine's HDMI picture.

## 📚 Table of Contents

- [What it does](#-what-it-does)
- [Compatibility](#-compatibility)
- [Requirements](#-requirements)
- [Install](#-install)
- [Usage](#-usage): [HDMI](#connect-the-machine-by-hdmi), [phone camera](#or-use-a-phone-camera), [first evening](#your-first-evening), [AI assistant](#with-an-ai-assistant), [in the browser](#in-the-browser-without-the-app)
- [Configuration](#️-configuration)
- [Troubleshooting](#️-troubleshooting)
- [Your data](#-your-data)
- [Contributing](#-contributing)

## 🎯 What it does

You play, Pin Stream keeps the scores. It watches the display of the machine and shows the game on every phone, tablet and PC in your network.

- **Live scores** of up to four players, with the current ball and whose turn it is.
- **Names and lists:** high scores, best of the day, rating of the evening, duels, badges and a small knockout tournament.
- **Who is next:** a queue puts people on their player when the next game starts.
- **Voices and fireworks:** invented characters call out who is up and who won.
- **A coach** gives everybody one goal that fits how they play.
- **A demo** plays an invented evening, so you can try everything without a machine.

It never guesses: a picture that is not a clean score screen is skipped. Nothing is changed in the software of the machine.

## 📋 Compatibility

- Cactus Canyon Remake with the 256 × 64 dot display. Other machines are not supported.
- One to four players, scores up to 999,999,999. Scores from 100,000,000 have not been checked at a real machine yet.
- The desktop app is made for Windows, macOS and Linux. So far it was only tested on Windows, also at a real machine with a capture card.
- Works with every rules setting (G.26 CODE). Only with UPDATE KIT (Lyman) does the machine show the scores before each ball. With ORIGINAL or EXTENDED the app sees the launch by the awards of the skill shot instead; the best ball may then miss balls whose first score was not to be seen.

## 🧰 Requirements

A computer near the machine and one of these two ways to get the picture:

| | HDMI (recommended) | Phone camera (to try out) |
|---|---|---|
| You need | passive HDMI splitter, HDMI capture card for USB | phone, tripod, machine set to FREE PLAY |
| Work on the machine | one splitter behind the display | none |
| How well it reads | best | about 9 of 10 score pictures in our test video |
| Not tested yet | capture cards with another chip than the MS2130 | a live phone, other phones |

## 📥 Install

1. Download Pin Stream for your system from the [latest release](https://github.com/druckgott/cactus-canyon-remake-scoreboard/releases/latest) and unpack it.
2. Start it. The program is not signed, so Windows may warn you: click **More info**, then **Run anyway**. On a Mac allow it under **System Settings**, **Privacy & Security**.
3. No machine at hand? Click **Start the demo** on the scoreboard.

When a newer version is out, a button for it appears in the menu. Nothing is installed without a click.

## ✨ Usage

### Connect the machine by HDMI

The picture for the display also has to reach the computer. A splitter behind the display makes a second copy of it, and a capture card turns that copy into a webcam.

![Before: the computer of the machine is connected straight to its display. With Pin Stream: a passive splitter behind the display passes the picture on through output 2, and output 1 goes to a USB capture card in your computer.](docs/hdmi-connection.svg)

**What you need**

| Part | What to look for | What we use |
|---|---|---|
| HDMI splitter, 1 in, 2 out | **passive: works without its own power supply** | Ligawo 6518706, POWER socket left empty |
| HDMI capture card for USB | shows up as a webcam (UVC, no driver), 1280 × 720 with 30 fps or more | card with the MS2130 chip, called "USB2 Video" in Windows; similar cards are sold under many names |
| Two HDMI cables | one short, from the splitter to the display; one from the splitter to the capture card | |
| Panel-mount HDMI socket | optional, to plug in from outside | see the pictures |

**Why passive?** The splitter sits between the machine and its display. One that needs a power supply passes nothing on without it, so the display of the machine stays dark whenever the supply is not plugged in. A passive one takes the little power it needs from the HDMI cable and simply runs with the machine.

**Other parts that should work** (not tried by us):

- **Splitter:** [FeinTech VSP01204](https://feintech.eu/en/blogs/know-how/hdmi-splitter-fuer-2-displays). The maker says it is powered over HDMI and needs no power adapter in most cases. Its input is a fixed cable with a plug, so you also need an HDMI coupler (socket to socket) for the cable of the machine.
- **Capture card:** any USB 3 stick with the MS2130 chip, for example the ["Mini U3"](https://www.cnx-software.com/2022/11/07/ms2130-based-4k-hdmi-to-usb-3-0-video-capture-dongle-sells-for-19/). It takes its power from the USB port.

When you buy another splitter, look for "no power supply needed" or "powered by HDMI". A splitter that comes with a power adapter usually needs it. A switch, which shows only one output at a time, does not work.

**How to connect it**

1. **Switch the machine off** and pull the mains plug before you open the head.
2. Pull the HDMI cable out of the back of the display and plug it into **INPUT** of the splitter.
3. Connect **OUTPUT 2** to the display with the short cable.
4. Connect **OUTPUT 1** to the capture card, directly or through the panel-mount socket. Both outputs carry the same picture, so the other way round is fine too.
5. Switch the machine on. Its display has to work as before, also without the computer.
6. Plug the capture card into the computer, best into a USB 3 port. The menu shows **HDMI connected** as soon as the picture arrives. If it does not, choose the card under **Video**, **Camera**.

| Splitter behind the display | Socket for the second output, outside | The same socket, inside |
|---|---|---|
| ![HDMI splitter with a cable in its input, a short cable in one output and nothing in its power socket](docs/hdmi-splitter.jpg) | ![HDMI socket screwed into a perforated metal plate](docs/hdmi-socket-front.jpg) | ![Back of the socket with its cable](docs/hdmi-socket-back.jpg) |

To go back, plug the cable of the machine into the display again.

### Or use a phone camera

Pin Stream finds the display in the phone's picture, straightens it and reads it like the HDMI picture. HDMI stays the better way: a phone misses more, and the scores before each launch are not read.

![Pinball machine from above, from the side and from the front, with good and bad places for the phone. Good: on a tripod beside the cabinet, left or right, between the head and the player, 70 to 120 cm from the display.](docs/phone-position.svg)

1. **Tripod:** put it beside the cabinet, left or right, between the head and the player. Not behind the player, who would cover the display.
2. **Phone:** sideways, 70 to 120 cm from the display and roughly at its height. The display should fill about half of the picture's width.
3. **Connect:** use the phone as a camera on the computer. On Windows 11: **Settings**, **Bluetooth & devices**, **Mobile devices**.
4. **Choose it** in Pin Stream under **Video**, **Camera**, and bring the display into the dashed frame.
5. **Play:** start a game. As soon as BALL and the scores show, the menu says **Phone sees the display**.

**Video** then shows how well the phone is placed, what to change and how many score pictures were read. If somebody bumps into the tripod, Pin Stream finds the display again at the next score. A finished phone video works too: **Play a recording**.

### Your first evening

1. **People:** add everybody and switch on who is there today.
2. **Scoreboard:** put people on the places of the next game, by dragging or tapping. They move onto their player when the game starts.
3. **Other devices:** open the address shown under **Settings** on any phone or tablet in the same network. Everyone may watch. To operate, click **Operate** and enter the PIN, also shown there.
4. **Voices:** choose who speaks under **Settings** and load the voices there once (220 MB, not on Macs with an Intel processor). Without them the voice of the device speaks.
5. **Statistics:** champions, curves, badges and duels fill up as you play. **Share** turns a list into a picture for WhatsApp or anywhere else.

A game counts only if its start was seen and it was played to the end. A wrong name can still be changed afterwards.

### With an AI assistant

An assistant that speaks [MCP](https://modelcontextprotocol.io), such as Claude, can read the scores, statistics and finished games, put people on the list for the next game and say who plays. It cannot delete or change games, people or settings.

Address and PIN are under **Settings**, **AI assistant**, together with the finished command for Claude Code:

```
claude mcp add --transport http pin-stream http://localhost:8050/mcp --header "x-pin: YOUR-PIN"
```

Any other client connects to the same address over "Streamable HTTP" and sends the PIN in the header `x-pin`. Pin Stream has to be running.

### In the browser, without the app

The same interface with the same names, scores and settings also runs as a page. You need [Node.js](https://nodejs.org) 22.18 or newer.

1. On Windows double-click `scripts\start.cmd` and keep its window open. On macOS and Linux run `npm ci` once, then `npm start`.
2. Open the address from the window in Chrome or Edge on this computer.

Close the app first: both use the same data and the same capture device.

## ⚙️ Configuration

Pin Stream is set up under **Settings**. In the browser it also takes these options, for example `scripts\start.cmd --port 8060` or `npm start -- --port 8060`:

| Option | Meaning | Default |
|---|---|---|
| `--port` | port for this computer and the phones | `8050`, or a free one |
| `--data` | folder for names, scores, settings and recordings | the one of the app |
| `--debug-ids` | shows requirement IDs in the page | off |

## 🛠️ Troubleshooting

- **No picture from the machine:** choose the camera under **Video** and close other programs that use the capture device.
- **The display of the machine stays dark:** the splitter needs a power supply. Use a passive one, see [HDMI](#connect-the-machine-by-hdmi).
- **The picture stays black or green:** the capture card gets no HDMI signal. Check the cable and whether the machine is running.
- **No scores although the picture is there:** Pin Stream looks for the dots until it reads the first score. During animations no reading is normal. If it stays that way, click **Search automatically** under **Video** while a score shows, or click **Show frame** and lay the frame over the dots by hand.
- **The phone does not find the display:** the machine has to show BALL at the bottom left and FREE PLAY at the bottom right. Compare the place of the phone with the [picture above](#or-use-a-phone-camera).
- **Other devices cannot open the page:** allow Pin Stream (Node.js if you use it without the app) in the firewall for private networks.
- **A recording does not play:** Pin Stream cannot play recordings in MPEG-4 Part 2. Convert them to H.264 first.

## 💾 Your data

Names, scores and settings stay on your computer. The app and the page in the browser share one data folder: `%LOCALAPPDATA%\Pin Stream` on Windows, `~/Library/Application Support/Pin Stream` on macOS, `~/.local/share/pin-stream` on Linux. Videos and snapshots are in its folder `recordings`.

## 💡 Credits

The characters speak with Blue TTS v3 and polyg2p by Maxim Melichov; their licenses are listed in the app under **Settings**.

## 🤝 Contributing

You need Node.js 22.18 or newer. `npm ci` loads the packages, then:

| Command | What it does |
|---|---|
| `npm run desktop` | builds and opens the app |
| `npm run dev` | prints an address for Chrome or Edge that shows every change to `src/ui` at once; test data in `dist/dev-data`, another folder with `-- --data <dir>` |
| `npm run dist` | builds the installer for your system into `release` |
| `npm test`, `npm run typecheck`, `npm run lint` | check the app |

## 📄 License

MIT with an attribution requirement © druckgott, see [LICENSE](LICENSE). If you pass on this project, a modified version or something built from it, you must name it and link to https://github.com/druckgott/cactus-canyon-remake-scoreboard, visible in your README and in the user interface. This project is not connected to the maker of the pinball machine and contains no game files.
