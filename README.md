# Low-Poly Sports: phone-controlled motion game

Tennis, badminton, cricket, archery, wizard duels, car racing and bike racing in first person, with a realistic look (soft lighting, distance fog, shadows, vignette). The menu has a Look switch if you prefer the cel-shaded cartoon style with ink outlines. Play solo against the CPU or 2 players on split screen.
Your phone is the controller: its gyroscope aims and swings, and its screen buttons do the rest.

## Setup (once)
1. Install Node.js 16 or newer (https://nodejs.org). No other packages are needed.
2. In this folder run:  `node server.js`
3. On the laptop open  http://localhost:8080  (Chrome or Edge recommended).
4. On each phone (same Wi-Fi as the laptop) open the **https://** address printed in the terminal
   (for example https://192.168.1.20:8443/pad). The browser warns about the certificate because it is self-signed:
   tap Advanced, then Proceed. HTTPS is required, otherwise phones block the gyroscope.
5. Tap **Start** on the phone. On iPhone, tap Allow when it asks for motion access.
6. Phone 1 becomes Player 1, phone 2 becomes Player 2. The menu shows the connected phones.

No phone? Player 1 can use the mouse: move to aim, click to swing, Space for A.

## Phone controls
- Hold the phone like a TV remote, screen toward you, top edge pointing at the laptop.
- The phone screen changes with each game (action, racing, wand, duel and gun layouts). A small radar at the top shows where the phone is pointing.
- **CENTER / B** recenters your aim (press it whenever the aim drifts).
- **A** is the main action button. **PAUSE / C** pauses.
- Swing the phone like a racket or bat. Faster swing means more power.

## Playing without a phone controller
You do not need a second device. Pick whichever fits:

- **Keyboard and mouse (PC)**: move the mouse or use the arrow keys / WASD to aim. Space = A (toss, draw, fire, cast), Enter or a mouse click = swing, B recenters, Esc pauses.
  - Racing: W / S gas and brake, A / D (or arrows) steer, E / Q gears, Space nitro.
  - Zombie Survival: Space or click fires, R reloads, Q / E (or 1 2 3) changes gun.
  - Western Duel: H holsters or draws, then aim and fire. Wizard Duel: hold Space and move the mouse or arrows to draw, F dodges.
- **Phone or tablet only (on-screen controls)**: open the game address on the phone itself (use the laptop's `http://<ip>:8080`, or run the server on the phone's network). In landscape you get on-screen buttons: drag anywhere to aim, tap to swing, plus ACTION / FIRE / RELOAD / GUN / HOLSTER / GAS / BRAKE / gear / NITRO buttons for each game. Racing steers with the arrow buttons, or tap TILT to steer by tilting the device. The menu option **Controls: On-screen** forces these buttons on any screen.
- **Phone as a controller**: the original mode, with the gyroscope. Two players still need two phones (or one phone plus one keyboard / touch player).

## Sports
- **Tennis / Badminton**: press A to toss or serve, then swing. Aim by pointing. The player runs to the ball automatically.
- **Cricket**: 6 balls, 2 wickets per innings. Batting: swing as the ball reaches you. Bowling (2P): press A, then swing your arm to release. Innings swap automatically.
- **Archery**: hold A to draw, release to shoot. Hold B to steady your breath. Watch the wind flag. 6 arrows from 25, 35 and 45 m.

- **Car / Bike racing**: 3 laps against 4 rivals. Hold the phone sideways like a steering wheel (or handlebars), screen facing you, with auto-rotate on, and tilt left and right to steer. The phone screen switches to racing buttons:
  - GAS (right) and BRAKE (left). Hold BRAKE when stopped to reverse.
  - **+** / **-** change gear (manual gearbox, 6 gears). Shift up before the rev bar hits red, and down before slow corners. Choose **Auto** in the menu if you prefer.
  - NITRO gives a short boost. CENTER resets the wheel if it pulls to one side (it also centers itself at GO).
  - Bike view leans into corners. Keep off the grass, it slows you down.
  - Keyboard for player 1: W/S gas and brake, A/D steer, E/Q gears, Space nitro.

- **Wizard Duel**: Best of 3 rounds against the CPU or a friend. Your phone is the wand: hold it like a wand with the top edge pointing at the screen (not straight up at the ceiling). The phone shows CAST, CENTER and DODGE buttons.
  - Hold **CAST** and draw a shape in the air, then release to cast it. Draw it about as big as your hand can sweep, 20 to 40 degrees across.
  - Circle = Shield (25 mana). Triangle = Fireball (30). Zigzag Z = Lightning (20). V = Heal (35).
  - **DODGE** leaps aside toward the way your wand is pointing. Fireballs are slow and can be dodged or shielded, lightning is fast. Mana refills over time.
  - CENTER recenters the wand. Keyboard for player 1: hold Space and move the mouse, F to dodge.
- **Western Duel** (1P, or 2P co-op): best of 5 rounds, first to 3. Holster by pointing the phone down at the floor. Wait. At the bell and the DRAW flash, flick the phone up, aim at the outlaw and press **FIRE** (A). Pressing early or raising the phone before the bell loses the round, and from round 2 there are fake sounds. Body hits count, headshots show on screen. In co-op each of you duels your own outlaw at the same moment and both must win the round. Mouse: move to the bottom of the screen to holster, then aim and click or press Space.

- **Zombie Survival** (1P, or 2P co-op): defend the farm wave after wave. Zombies chew through the three barricade sections, then come for you. Walkers, fast runners, acid-spitting spitters (they damage the barricade from afar), brutes and a boss every 5th wave. Aim by pointing the phone, **FIRE** with A (headshots do 2.5x).
  - Three guns with their own ammo: pistol (12 rounds, plentiful), shotgun (6 shells, 8 pellets, close range), rifle (5 rounds, 60 damage, zoomed). Switch with **GUN -** / **GUN +** (E / F).
  - Reload with **RELOAD** (D) or flick the phone down 35 degrees and back up. You also auto-reload when the magazine runs dry.
  - Between waves the barricade is repaired, health and ammo are partly restored and a downed partner is revived. In co-op a downed player is revived automatically after 10 seconds as long as the partner stays alive. Both down means game over.
  - Keyboard for player 1: Space or click to fire, R reload, Q / E or 1 2 3 to change gun.


## Troubleshooting
- Phone cannot open the page: check both devices are on the same Wi-Fi, and allow Node through the laptop firewall. Guest Wi-Fi often blocks device-to-device traffic.
- "Not on HTTPS" or no motion: use the https:// address, not http://.
- Wrong IP shown: set it yourself, e.g. https://YOUR-LAPTOP-IP:8443/pad
- Ports busy: `PORT=9000 HTTPS_PORT=9443 node server.js`
- Game is slow: lower the window size or close other tabs; resolution adapts automatically.
- Aim feels too fast or slow: change Sensitivity in the menu.

## On-screen controls update

- **Wizard Duel:** tap SHIELD, FIRE, BOLT or HEAL to cast (no drawing needed); the two round buttons dodge left or right.
- **Cricket:** tap LEFT, STRAIGHT or RIGHT to play a shot as the ball arrives (tapping the screen also plays straight). Toggle LOFT first to hit it in the air. When bowling, press RUN UP, then a direction button to deliver.
- **Cricket overs:** choose 1 to 5 overs in the menu. Wickets scale with overs (overs + 1).

## Deploy on Render

1. Push this folder to a GitHub repository.
2. In Render choose **New > Blueprint** (reads `render.yaml`) or **New > Web Service** with build `echo ok` and start `node server.js`.
3. Open the `onrender.com` address. HTTPS and secure WebSockets come from Render, so phone gyro works.
4. Phones: use the QR code in **Connect phone**; it carries a private pairing key so different visitors never mix.

The free plan sleeps after inactivity, so the first load can take about a minute.
