# Carom

A pocket-sized tactics game about knocking things into other things. Twelve floors, one thumb, no signal needed.

Play it at https://jameshpark.github.io/carom/. On an iPhone, use Share -> Add to Home Screen, then open it once from the icon while you're online. After that it works in Airplane Mode.

## Working on it

No build step and no dependencies. The site is `site/`.

```
npm run serve     # http://localhost:4173
npm test
npm run balance -- casual 60 cue 0    # simulated runs: skill, count, player, stakes
```

`engine.js` holds the rules and never touches the page. `view.js` turns a turn's event log into animation. Pushing to `main` runs the tests and publishes.
