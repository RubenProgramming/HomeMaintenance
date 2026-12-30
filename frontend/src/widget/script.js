import bron from './mijn-huis.scriptable.js?raw'

// Het script voor Scriptable, met het adres van de server en jouw code erin. Een functie als vervanging: dan heeft een $ in de
// waarde geen bijzondere betekenis.
export function widgetScript({ server, code, app }) {
  const waarden = { __SERVER__: server, __CODE__: code, __APP__: app }
  return bron.replace(/'(__(?:SERVER|CODE|APP)__)'/g, (_, naam) => JSON.stringify(waarden[naam]))
}
