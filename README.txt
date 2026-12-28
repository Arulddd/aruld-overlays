CASTER OVERLAYS - SETUP
=============================

WHAT'S INCLUDED
  - Scorebug       : top-centre bar over gameplay (teams, map score, series score, map/mode, BO5 pips)
  - Matchup / Veto : full-screen scene (VS card + all 5 maps with results / LIVE / upcoming)
  - Control panel  : where you type team names, logos and scores; the overlays update instantly

ONE-TIME SETUP
  1. Install Node.js (LTS) from https://nodejs.org if you don't have it.
  2. Unzip this folder somewhere permanent, e.g. Documents

EVERY STREAM
  1. Double-click start.bat (keep the black window open while streaming).
     The control panel opens in its own window automatically.
     Windows: once you've installed the desktop app (below), use the
     "Aruld's Caster Control Panel" icon instead - no black window.

DESKTOP APP (Windows, one time)
  1. Open the panel with start.bat as normal.
  2. At the very bottom of the panel click "install desktop app".
     An "Aruld's Caster Control Panel" icon appears on your desktop and in
     the Start menu. Right-click it in the taskbar -> Pin to taskbar if you like.
  3. Close the black window. From now on just open the icon:
     - the panel opens as its own app window (no address bar or tabs)
     - it runs quietly in the background (no black window)
     - a small "A" icon sits in the tray by the clock: double-click it to
       reopen the panel, right-click -> Stop panel to close everything
  Closing the panel window does NOT stop your overlays. To stop completely use
  the tray icon or "stop panel" at the bottom of the panel.
  If anything goes wrong, start.bat still works and shows any error messages.
  Node.js is still needed.

ADD TO OBS (one time)
  Scorebug (made for the in-game Codcaster view):
    Sources -> + -> Browser
    URL:    http://localhost:7777/scorebug.html
    Width 1920, Height 1080. Put it ABOVE your game capture.
    It covers only the ALPHA / BRAVO header bars with your team names, logos and
    series wins. The game's player lists, live score and timer stay visible.
    Your game capture must fill the whole 1920x1080 canvas so everything lines up.
    Team A (left) = Alpha, Team B (right) = Bravo. If they're the wrong way round,
    press "Swap sides" in the control panel.

  Classic scorebug (for gameplay WITHOUT the Codcaster HUD):
    URL:    http://localhost:7777/scorebug-classic.html  (same size)

  Matchup / Map veto (use as its own scene between maps):
    Sources -> + -> Browser
    URL:    http://localhost:7777/matchup.html
    Width 1920, Height 1080

  Starting soon / BRB / Ending screen (one scene, switch it from the panel):
    Sources -> + -> Browser
    URL:    http://localhost:7777/screen.html
    Width 1920, Height 1080

  Intro animation: on the matchup (and screen) source, tick
    "Refresh browser when scene becomes active" so the intro plays every time
    you switch to that scene. "Play intro now" in the panel replays it any time.

  Control panel inside OBS (optional, handy):
    Docks -> Custom Browser Docks...
    Name: Caster Control   URL: http://localhost:7777/control.html

  Tip: if an overlay ever looks stuck, right-click the source -> Refresh.

USE YOUR OWN CASTER LOGO (first time)
  - In the control panel, go to "Caster branding".
  - Type your caster name, then press Upload... and choose your logo.
    (A PNG with a transparent background looks best.)
  - Your logo replaces the default one on the scorebug ("CAST BY ...") and the
    matchup screen. Choose "No logo" to show your name as text instead.
  - Untick "Show CAST BY on scorebug" to hide it during gameplay.
  - Press "Save current as a caster profile" to keep your name + logo. Saved casters
    appear as buttons - click one to switch (handy when co-casting or sharing a PC).
    The x on a button removes that profile (the logo file itself is kept).

DURING A MATCH
  - Type team names/tags, pick or upload logos (saved into public\logos).
  - The live score comes from the game's Codcaster HUD - nothing to update mid-map.
  - When a map ends, go to the Series maps table: type the final score (left team
    first, e.g. 250-198), then pick the Winner. The live map moves on to the next one
    by itself, and the series score and the wins on the scorebug update automatically.
  - "Set live" on a row changes which map is being played, if you need to by hand.
  - Map pictures: pick one from the "Map picture" dropdown for each map. Use the + button
    to upload a new picture (saved into public\maps, so you only upload each map once).
    Picking a picture fills in the map name automatically if it's empty.
  - Map names: type them into the Series maps table (AEL order is preset:
    Hardpoint, S&D, Hijack, Hardpoint, S&D).
  - "Swap sides" flips the teams left/right, including past results.
  - "Reset series" clears everything for the next match (keeps the event title).

Your setup is saved automatically in state.json, so it survives restarts.

TOURNAMENT BRACKET (Challonge)
  OBS: add a Browser source (1920 x 1080) with  http://localhost:7777/bracket.html
  One-time: get your Challonge API key from https://challonge.com/settings/developer
            (log in, generate a v1 key) and paste it under "Tournament bracket" -> Save key.
            The key is kept on this PC only (challonge.json) and never shown on stream.
  Each event: paste the bracket link (e.g. https://challonge.com/abc123) and press Load / Refresh.
  - Single and double elimination are supported (round robin / Swiss aren't yet).
  - Team logos appear automatically when a team logo you've uploaded has the same name
    as the team on Challonge (e.g. "Syntax Gangz.png").
  - Big double-elimination brackets: use "Bracket view" to show just the winners or losers
    half, much larger.
  - Free Challonge accounts get a limited number of API requests a month (about 500).
    Each Load/Refresh uses one; auto-refresh every 5 minutes uses about 12 an hour.
    The panel shows how many you've used this month.

STREAM SCREENS (Stream screens tab)
  - Pick Starting soon, Be right back or Thanks for watching.
  - Optional heading and message. Press 2/5/10/15 min (or type minutes + Start) for a
    countdown; "+1 min" adds time; when it ends it shows "Starting now" / "Back any
    second" (or your own text).
  - It shows the teams: up next, the score so far, or the final result.
  - Layout: drag the items (logo, event, heading, glow line, message, countdown, teams)
    into any order, hide any of them, line everything up left / centre / right, put it
    at the top / middle / bottom, and resize the logo, heading, message, countdown and
    teams. Quick layouts: Centred, Left column, Low & left, Big countdown.

SPINS (Stream screens tab -> Spins)
  - A screen with a countdown and the money raised towards the next team respin.
  - Set "Needed to respin" and "Each respin, raise the target by". Add money as it comes
    in with +£1 / +£2 / +£5 / +£10 / +£20 or any amount (-£1 / -£5 to fix a mistake).
  - When the target is reached the bar fills and RESPIN! shows. Press "Respin done -
    next spin": the spin number goes up, the target goes up, raised goes back to £0
    (or keeps the extra, if ticked) and the countdown restarts (if ticked).
  - "Start spins again" goes back to Spin #1 and your first target.
  - Untick "Show the money" for a screen with just the timer.
  - Team randomiser: pick 2, 3 or 4 players per team, paste the names (one per line),
    press "Randomise teams". The teams spin and land on the Spins screen. Players who
    don't fit show as "Not placed" (or go in a smaller last team). Tick "Re-randomise
    the teams when I press Respin done" to get new teams on every respin. The teams fill the
    space beside the timer and money, and are sized to fit.

MORE LOOK & FEEL (Customisation tab)
  - Played maps: standard, winner's team colour, a "WIN" stamp, or faded out.
  - When the series is won: a WINNERS badge and the other team fades.
  - Intro animation: slide, fade or zoom, at fast / normal / slow, or off.
  - Background effects: embers, sparks, snow, smoke or dust, with an amount slider,
    plus darken and blur sliders for an uploaded background image.
  - Scorebug: what shows next to the map number, marker style, see-through
    background, and team colours on or off.
  - Scorebug team name bars: shape (square, slanted, clipped corners, arrow, rounded),
    background (dark, team colour fade, solid team colour, carbon fibre, stripes, hex
    mesh, brushed metal, glass, neon glow, or your own image with a darken slider),
    a team colour wash, where the team colour shows, and the score box style.
  - Bracket: show or hide seeds, scores and logos, line style, and a compact layout.
  All of it is saved with your caster profile, like the colours and fonts.

OBS COMMAND CENTRE (control OBS from the panel)
  Switch scenes, go live / end stream, record, see stream health and change
  audio - all from the panel's OBS tab, without opening OBS.
  One-time setup (needs OBS 28 or newer):
    1. In OBS: Tools -> WebSocket Server Settings -> tick "Enable WebSocket server".
    2. Click "Show Connect Info" and copy the Server Password.
    3. In the panel: OBS tab -> paste the password -> Connect.
  It reconnects by itself every time after that (untick "Connect automatically"
  to stop that). OBS still has to be running - you just don't need to look at it.
  Link stream screens to scenes: pick an OBS scene for Starting soon, BRB,
  Thanks for watching and Spins, and pressing that button on the Stream screens
  tab switches OBS to that scene too.
  The password is saved only on this PC, in obs.json - don't share that file.

USAGE CHECK-INS
  While the panel is running it sends Aruld a small check-in about every 5 minutes, so he
  can see how many people use it. It contains only: your licence ID, the name on your
  licence key, the version, the pack name, and whether any overlays are open. Nothing else
  is sent - no IP address is stored, and nothing about your stream, OBS or PC.

UPDATES
  When a new version is released, the control panel shows "UPDATE AVAILABLE" at the top.
  Press "Update now" - it downloads the new version and restarts by itself (OBS reloads
  automatically). Your logos, caster profiles, map pictures and match details are kept.
  The version number is shown at the bottom of the control panel.

FONT LICENCES
  The built-in fonts are free fonts, included under the SIL Open Font License 1.1:
  - Rajdhani: Copyright (c) 2014 Indian Type Foundry (info@indiantypefoundry.com)
  - Teko: Copyright 2023 The Teko Project Authors (https://www.github.com/googlefonts/teko)
  - Oswald: Copyright 2016 The Oswald Project Authors (https://github.com/googlefonts/OswaldFont)
  - Bebas Neue: Copyright 2019 The Bebas Neue Project Authors (https://github.com/dharmatype/Bebas-Neue)
  - Barlow Condensed: Copyright 2017 The Barlow Project Authors (https://github.com/jpt/barlow)
  - Orbitron: Copyright 2018 The Orbitron Project Authors (https://github.com/theleagueof/orbitron)
  - Exo 2: Copyright 2013 The Exo 2 Project Authors (https://github.com/googlefonts/Exo-2.0)
  - Russo One: Copyright (c) 2011-2012, Jovanny Lemonad (lemonad@jovanny.ru), with Reserved Font Name "Russo"
  - Saira Condensed: Copyright 2016 The Saira Project Authors (omnibus.type@gmail.com), with reserved font name "Saira".
  - Chakra Petch: Copyright 2018 The Chakra Petch Project Authors (https://github.com/m4rc1e/Chakra-Petch.git)
  - Montserrat: Copyright 2011 The Montserrat Project Authors (https://github.com/JulietaUla/Montserrat)
  - Anton: Copyright 2020 The Anton Project Authors (https://github.com/googlefonts/AntonFont.git)

  This Font Software is licensed under the SIL Open Font License, Version 1.1.
  This license is copied below, and is also available with a FAQ at:
  http://scripts.sil.org/OFL
  
  
  -----------------------------------------------------------
  SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
  -----------------------------------------------------------
  
  PREAMBLE
  The goals of the Open Font License (OFL) are to stimulate worldwide
  development of collaborative font projects, to support the font creation
  efforts of academic and linguistic communities, and to provide a free and
  open framework in which fonts may be shared and improved in partnership
  with others.
  
  The OFL allows the licensed fonts to be used, studied, modified and
  redistributed freely as long as they are not sold by themselves. The
  fonts, including any derivative works, can be bundled, embedded,
  redistributed and/or sold with any software provided that any reserved
  names are not used by derivative works. The fonts and derivatives,
  however, cannot be released under any other type of license. The
  requirement for fonts to remain under this license does not apply
  to any document created using the fonts or their derivatives.
  
  DEFINITIONS
  "Font Software" refers to the set of files released by the Copyright
  Holder(s) under this license and clearly marked as such. This may
  include source files, build scripts and documentation.
  
  "Reserved Font Name" refers to any names specified as such after the
  copyright statement(s).
  
  "Original Version" refers to the collection of Font Software components as
  distributed by the Copyright Holder(s).
  
  "Modified Version" refers to any derivative made by adding to, deleting,
  or substituting -- in part or in whole -- any of the components of the
  Original Version, by changing formats or by porting the Font Software to a
  new environment.
  
  "Author" refers to any designer, engineer, programmer, technical
  writer or other person who contributed to the Font Software.
  
  PERMISSION & CONDITIONS
  Permission is hereby granted, free of charge, to any person obtaining
  a copy of the Font Software, to use, study, copy, merge, embed, modify,
  redistribute, and sell modified and unmodified copies of the Font
  Software, subject to the following conditions:
  
  1) Neither the Font Software nor any of its individual components,
  in Original or Modified Versions, may be sold by itself.
  
  2) Original or Modified Versions of the Font Software may be bundled,
  redistributed and/or sold with any software, provided that each copy
  contains the above copyright notice and this license. These can be
  included either as stand-alone text files, human-readable headers or
  in the appropriate machine-readable metadata fields within text or
  binary files as long as those fields can be easily viewed by the user.
  
  3) No Modified Version of the Font Software may use the Reserved Font
  Name(s) unless explicit written permission is granted by the corresponding
  Copyright Holder. This restriction only applies to the primary font name as
  presented to the users.
  
  4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
  Software shall not be used to promote, endorse or advertise any
  Modified Version, except to acknowledge the contribution(s) of the
  Copyright Holder(s) and the Author(s) or with their explicit written
  permission.
  
  5) The Font Software, modified or unmodified, in part or in whole,
  must be distributed entirely under this license, and must not be
  distributed under any other license. The requirement for fonts to
  remain under this license does not apply to any document created
  using the Font Software.
  
  TERMINATION
  This license becomes null and void if any of the above conditions are
  not met.
  
  DISCLAIMER
  THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
  EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
  MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
  OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
  COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
  INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
  DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
  FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
  OTHER DEALINGS IN THE FONT SOFTWARE.
