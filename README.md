# ZombieBomber

A co-op first person zombie shooter that runs in the browser. Hold a city of 96,000 people against the horde, jump between soldiers from the recon map, and fly your own air strikes. Up to six players.

## Play

**On your computer:** install [Node](https://nodejs.org), then run

```
npm start
```

and open http://localhost:8080.

**On the web:** in this repository open Settings > Pages, choose "Deploy from a branch", pick the branch and `/ (root)`, and save. There is nothing to build.

**With friends:** press "Host co-op" and send them the invite link or the five character code. They can join before or during a mission. The host's computer runs the match, so it ends if the host closes the tab.

## Controls

| Key | Does |
| --- | --- |
| W A S D, Space | Move, jump |
| Shift or C | Crouch, slide at speed |
| Left and right mouse | Fire, aim |
| R, Q or mouse wheel | Reload, swap gun |
| G | Throw a grenade |
| F | Take out the launcher, press again to put it away |
| E | Fly the drone, or place C4 or a Claymore, whichever you packed |
| X | Blow up your C4 |
| M or Tab | Recon map, pick a blue dot to become that soldier |
| 3, 4, 5 | Fly a cruise missile, F-35 or AC-130 (costs supply, earned by kills) |

On a phone or tablet, hold it sideways if you can:

| Touch | Does |
| --- | --- |
| Left thumb, anywhere on the left | Move |
| Right thumb, anywhere else, even on a button | Look |
| Aim | Tap to look through the sight, tap again to lower it |
| Fire, Jump, Slide, Reload | What they say |
| Frag, Burn or Stun | Throw a grenade |
| Drone, C4 or Mine | Use your gadget. Blow shows up once C4 is out |
| The three gun buttons | Swap gun, the third is the launcher |
| The radar | Recon map: tap a blue dot, then Drop in |
| Strikes | Pick a cruise missile, F-35 or AC-130 |

Settings has look speed, aim assist, button size, and a hold-to-aim option. On an iPhone, Share then Add to Home Screen plays it full screen.

## Gear

The Gear tab in the armory picks one grenade, one launcher and one gadget. They stay with you when you switch soldiers, and each one refills on its own.

| Slot | Choices |
| --- | --- |
| Grenade | M67 frag, AN-M14 thermite that keeps burning, M84 stun that freezes a crowd |
| Launcher | RPG-7, M32 six shot grenade launcher |
| Gadget | A drone you fly, C4 you set off yourself, a Claymore that goes off when a zombie walks up |

You see through the camera on the drone's nose, as a pixelated video feed. Static builds up as you get far from your soldier, fly behind buildings or dive. It looks with the mouse, flies with W A S D, climbs with Space and drops with Shift. Left click drops one of four grenades inside the orange ring, right click rams the drone into whatever you point at, and E brings it home. While you fly the drone or a strike, zombies ignore your soldier and nothing can hurt them.

## The F-35

It holds its height by itself, above the rooftops. The red target on the ground shows where the next bomb will land and how wide the blast is, and it counts the zombies inside. The mouse steers and moves the target closer or farther, W and S set the speed, and left click drops one of eight guided bombs.

## How a mission works

The city is surrounded. North, East, South and West each have their own front line, with City Hall (or the casino, the hotel, the clock tower) in the middle. Hold the district in front of the line and people keep evacuating. Lose it and that side falls back one district, along with everyone still in it. Take the point ahead of the line to push that side out again, and clear the nest at the edge of the city to stop zombies coming from there. Every base you take lands one or two fresh operators on it. They hold that side, you can switch to them, and they keep coming back until the base falls again.

**You win** by burning all four nests, or by holding until the last helicopter leaves after 15 minutes. **You lose** when the middle of the city falls. Either way the score comes up, and everyone moves on to the next city.

## Cities

Chicago, Las Vegas, Anchorage, Miami and London, in shuffled order. All five get played before one comes back, and the places to fight over move around each time.

## Add to it

Most of the game is data in [`src/shared/config.js`](src/shared/config.js). Change a number, refresh, and it is in the game.

| To change | Edit |
| --- | --- |
| Guns, launchers, grenades, gadgets, attachments, perks, soldiers, strikes, difficulty | `src/shared/config.js` |
| Zombie types and what mutates into what | `ZTYPES` and `MUTATIONS` in `src/shared/config.js` |
| What each zombie looks like, normal and mutated | `BODIES` in `src/client/zombies.js`, how they move in `src/client/actors.js` |
| Districts, sides, how far the front lines move | `POINTS`, `SIDES` and `REACH` in `src/shared/config.js` |
| Cities: name, light, weather, trees, places, or add a new one | `MAPS` in `src/shared/maps.js` |
| How many operators land on a base you take, and who | `REINFORCE` and `RESERVES` in `src/shared/config.js` |
| Rain, snow and dust | `src/client/weather.js` |
| Streets, buildings, what each district looks like | `src/shared/layout.js` |
| Gun models | `MODELS` in `src/client/gunmodels.js`, attachments in `src/client/guns.js` |
| Grenades, C4, Claymore and drone: models | `src/client/gearmodels.js` |
| How they fly, stick and go off | `src/client/gear.js`, blast sizes in `BLASTS` in `src/shared/config.js` |
| How the drone and the strikes fly, slow motion | `src/client/powers.js`, slow motion is `SLOW` near the top |
| The drone's video look and flight numbers | `FEED` in `src/client/feed.js` |
| Colors, lighting, sky | `LOOKS` in `src/client/gfx.js` |
| Textures and pixel size | `src/client/textures.js` |
| Zombie and squad behavior, spawning, win and loss | `src/shared/sim.js` |
| Recon map | `src/client/recon.js` |
| Phone controls | `src/client/touch.js`, the `#touch` part of `index.html`, and the touch part of `css/style.css` |
| Sounds | `src/client/audio.js` |

A new gun needs an entry in `WEAPONS`, a model in `MODELS`, and its name in the `guns` list of a class.

The host runs `src/shared/sim.js` in a Web Worker 20 times a second and sends everyone a small snapshot. Players move and shoot on their own machine, so aiming feels instant for everybody. Players connect directly to each other through [PeerJS](https://peerjs.com), whose free public server is only used to find each other.

Handy web address options: `?map=miami` picks the city (`chicago`, `vegas`, `anchorage`, `miami`, `london`), adding `&seed=7` keeps its places the same every time, `?wave=6` starts with a bigger horde, `?q=low` or `?q=high` sets graphics, `?look=dusk` or `?look=day` changes the light.

```
npm test
```

plays the simulation without graphics, including one full unattended match.

## Credits

[Three.js](https://threejs.org) and [PeerJS](https://peerjs.com) (MIT), Michroma and Rajdhani fonts (OFL). Licenses are in `vendor/`. Everything else is generated by the code.
