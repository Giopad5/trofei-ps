// Legge il riepilogo trofei di un ID PlayStation e salva solo i conteggi in trofei.json.
// Il token arriva dal Secret PSN_NPSSO di GitHub: non scriverlo mai in questo file.
import { writeFile } from "node:fs/promises";
import {
  exchangeAccessCodeForAuthTokens,
  exchangeNpssoForAccessCode,
  getProfileFromUserName,
  getUserTrophyProfileSummary,
} from "psn-api";

const npsso = (process.env.PSN_NPSSO ?? "").trim();
const idOnline = (process.env.PSN_ID ?? "").trim();

// Esegue un passaggio e, se fallisce, dice quale. Non stampa mai il token.
async function passo(nome, funzione) {
  try {
    return await funzione();
  } catch (errore) {
    const testo = String(errore?.message ?? errore).replaceAll(npsso, "***");
    throw new Error(`${nome}: ${testo}`);
  }
}

async function main() {
  if (!npsso) throw new Error("Manca il Secret PSN_NPSSO nelle impostazioni del repository.");
  if (!idOnline) throw new Error("Manca PSN_ID nel file del workflow.");

  // 1. Token NPSSO -> codice -> token di accesso (dura poche ore)
  const accesso = await passo("Accesso non riuscito, forse il token e' scaduto", async () => {
    const codice = await exchangeNpssoForAccessCode(npsso);
    const token = await exchangeAccessCodeForAuthTokens(codice);
    if (!token.accessToken) throw new Error("Sony non ha restituito un token di accesso");
    return { accessToken: token.accessToken };
  });

  // 2. ID online -> numero interno dell'account
  const accountId = await passo(`Profilo ${idOnline} non leggibile`, async () => {
    const { profile } = await getProfileFromUserName(accesso, idOnline);
    if (!profile?.accountId) throw new Error("account non trovato");
    return profile.accountId;
  });

  // 3. Riepilogo trofei
  const dati = await passo("Trofei non leggibili, controlla la privacy", async () => {
    const r = await getUserTrophyProfileSummary(accesso, accountId);
    const t = r.earnedTrophies;
    const numeri = [t?.platinum, t?.gold, t?.silver, t?.bronze];
    if (!numeri.every(Number.isInteger)) throw new Error("risposta senza conteggi");
    return {
      id: idOnline,
      livello: Number(r.trophyLevel),
      progresso: Number(r.progress),
      totale: numeri.reduce((a, b) => a + b, 0),
      platino: t.platinum,
      oro: t.gold,
      argento: t.silver,
      bronzo: t.bronze,
      aggiornato: new Date().toISOString(),
    };
  });

  await writeFile("trofei.json", JSON.stringify(dati, null, 2) + "\n");
  console.log(`Fatto: ${dati.totale} trofei, livello ${dati.livello}.`);
}

main().catch((errore) => {
  console.error(errore.message);
  process.exitCode = 1;
});
