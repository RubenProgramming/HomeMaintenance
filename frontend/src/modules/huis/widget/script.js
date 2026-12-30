import bron from './onderhoud.scriptable.js?raw'

// Het script voor Scriptable, met jouw adres en code erin. Een functie als vervanging: dan heeft een $ in de
// waarde geen bijzondere betekenis.
export function widgetScript({ adres, code, app }) {
  const waarden = { __ADRES__: adres, __CODE__: code, __APP__: app }
  return bron.replace(/'(__(?:ADRES|CODE|APP)__)'/g, (_, naam) => JSON.stringify(waarden[naam]))
}
