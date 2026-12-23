import { euro } from '../../utils/geld'
import Info from '../../ui/Info'
import '../../ui/Financien.css'

// Hoe het jaar is opgebouwd: loon, vakantiegeld, extra's, en wat ervan op de jaaropgave komt.
// totaal: LoonTotaal uit de backend; vakantie: wanneer het betaald wordt ("in mei"); net: optioneel;
// winst: van je eigen onderneming(en), als die er dat jaar is
function LoonOpbouw({ totaal, vakantie = null, net = null, winst = null }) {
  const regels = [
    ['Loon', totaal.salary],
    ['Vakantiegeld', totaal.holiday, { klein: vakantie }],
    ['Eindejaarsuitkering', totaal.yearEnd],
    ['Bonussen', totaal.bonus],
    ['Bruto', totaal.gross, { vet: true }],
    ['Eigen pensioenpremie', -totaal.pension],
    ['Fiscaal loon', totaal.taxable, {
      vet: true,
      info: 'Verwacht bedrag op je jaaropgave. Het kan afwijken, bijvoorbeeld door een auto van de zaak of andere inhoudingen.',
    }],
    winst !== null && ['Winst ZZP', winst, { info: 'Wat je ontving min je kosten. Hier gaat nog belasting af: die betaal je via je aangifte.' }],
    winst !== null && ['Loon en winst samen', totaal.taxable + winst, { vet: true }],
    net && [winst === null ? 'Netto, geschat' : 'Netto loon, geschat', net.year, {
      info: 'Met de algemene heffingskorting en arbeidskorting, onder de AOW-leeftijd, alsof loon je enige inkomen is. Andere inhoudingen op je loonstrook tellen niet mee.',
    }],
  ].filter((r) => r && r[1] !== 0)
  return (
    <dl className="opbouw">
      {regels.map(([label, centen, { vet, klein, info } = {}]) => (
        <div key={label} className={vet ? 'opbouw__totaal' : undefined}>
          <dt>{label} {klein && <small>{klein}</small>} {info && <Info>{info}</Info>}</dt>
          <dd className="cijfers">{euro(centen)}</dd>
        </div>
      ))}
    </dl>
  )
}

export default LoonOpbouw
