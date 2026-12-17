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
     The control panel opens in your browser automatically.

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
  - When a map ends, type the final score (left team first, e.g. 250-198) and press
    "Map won by ...". It records the result and moves to the next map. The series
    score and the wins on the scorebug update automatically.
  - (The +1 / +5 / +10 live score buttons are only used by the classic scorebug.)
  - You can also set a winner and score directly in the Series maps table.
  - Map pictures: pick one from the "Map picture" dropdown for each map. Use the + button
    to upload a new picture (saved into public\maps, so you only upload each map once).
    Picking a picture fills in the map name automatically if it's empty.
  - Map names: type them into the Series maps table (AEL order is preset:
    Hardpoint, S&D, Hijack, Hardpoint, S&D).
  - "Swap sides" flips the teams left/right, including past results.
  - "Reset series" clears everything for the next match (keeps the event title).

Your setup is saved automatically in state.json, so it survives restarts.

UPDATES
  When a new version is released, the control panel shows "UPDATE AVAILABLE" at the top.
  Press "Update now" - it downloads the new version and restarts by itself (OBS reloads
  automatically). Your logos, caster profiles, map pictures and match details are kept.
  The version number is shown at the bottom of the control panel.
