// Voreinstellungen: Kategorien, Stichwörter für die automatische Zuordnung, Farben und Symbole.
export const OTHER = "Sonstiges", TR = "Umbuchung", SPLIT = "Aufgeteilt";

export const DEF_CATS = {
  out: ["Wohnen", "Lebensmittel", "Drogerie", "Mobilität", "Versicherungen", "Abos & Verträge", "Gesundheit", "Kleidung", "Freizeit", "Restaurant", "Geschenke", "Sparen"],
  in: ["Gehalt", "Nebeneinkommen", "Erstattung", "Kindergeld", "Zinsen & Dividenden"]
};

// Farbnummer 1–12 (gedeckte Palette, siehe styles.css) und Symbolname (siehe icons.js)
export const DEF_META = {
  "Wohnen": [10, "home"], "Lebensmittel": [1, "cart"], "Drogerie": [6, "sparkle"], "Mobilität": [3, "car"],
  "Versicherungen": [4, "shield"], "Abos & Verträge": [5, "repeat"], "Gesundheit": [7, "heart"], "Kleidung": [8, "shirt"],
  "Freizeit": [2, "star"], "Restaurant": [9, "fork"], "Geschenke": [7, "gift"], "Sparen": [5, "piggy"],
  "Gehalt": [1, "briefcase"], "Nebeneinkommen": [11, "coins"], "Erstattung": [3, "refund"], "Kindergeld": [9, "baby"],
  "Zinsen & Dividenden": [5, "chart"], [OTHER]: [12, "dots"], [TR]: [12, "swap"], [SPLIT]: [12, "split"]
};
// Diese Kategorien zählen standardmäßig nicht zum Tagesrahmen „Heute noch frei“ (feste, monatliche Kosten)
export const DEF_NODAILY = ["Wohnen", "Versicherungen", "Abos & Verträge", "Sparen"];
export const COLOR_NAMES = ["Salbei", "Mint", "Himmel", "Blaugrau", "Lavendel", "Flieder", "Rosa", "Koralle", "Apricot", "Sand", "Oliv", "Stein"];

export const ACC_KINDS = { giro: "Girokonto", spar: "Tagesgeld / Sparkonto", depot: "Depot", kredit: "Kreditkarte", bar: "Bargeld", sonst: "Sonstiges" };

export const KW = {
  out: {
    "Lebensmittel": "rewe,edeka,aldi,lidl,netto,penny,kaufland,tegut,globus,norma,denns,alnatura,bäckerei,baeckerei,backwerk,famila,marktkauf,nahkauf,flink",
    "Drogerie": "dm drogerie,dm-drogerie,dm fil,rossmann,müller drogerie,budni",
    "Mobilität": "deutsche bahn,db vertrieb,db fernverkehr,aral,shell,esso,tankstelle,bvg,mvg,hvv,kvb,rheinbahn,vrr,uber,bolt,flixbus,sixt,share now,parkhaus,apcoa,deutschlandticket",
    "Wohnen": "miete,hausgeld,nebenkosten,stadtwerke,vattenfall,e.on,eon,enbw,strom,rundfunk,beitragsservice,ikea,obi,hornbach,bauhaus",
    "Abos & Verträge": "netflix,spotify,amazon prime,prime video,disney,dazn,sky,telekom,vodafone,o2,telefonica,1&1,congstar,apple.com,itunes,youtube,fitx,mcfit,urban sports,clever fit,audible,openai,anthropic",
    "Versicherungen": "versicherung,allianz,huk,huk-coburg,ergo,axa,debeka,devk,generali,r+v,signal iduna,arag,hansemerkur,cosmosdirekt",
    "Gesundheit": "apotheke,arzt,zahnarzt,praxis,klinik,optik,fielmann,physio",
    "Kleidung": "zalando,h&m,zara,c&a,primark,about you,deichmann,snipes,uniqlo",
    "Restaurant": "lieferando,wolt,uber eats,bolt food,restaurant,mcdonalds,mcdonald's,burger king,starbucks,subway,kfc,cafe,pizzeria,imbiss",
    "Freizeit": "kino,cinemaxx,cineplex,steam,playstation,nintendo,eventim,ticketmaster,thalia,hugendubel,museum,schwimmbad",
    "Geschenke": "geschenk,blumen,fleurop",
    "Sparen": "sparplan",
    [TR]: "umbuchung,übertrag,uebertrag,eigenes konto,tagesgeld,kreditkartenabrechnung,depot,wertpapier"
  },
  in: {
    "Gehalt": "gehalt,lohn,bezüge,bezuege,entgelt",
    "Kindergeld": "familienkasse,kindergeld",
    "Erstattung": "erstattung,rückerstattung,rueckerstattung,finanzamt,retoure",
    "Zinsen & Dividenden": "zinsen,zinsgutschrift,dividende,ausschüttung,ausschuettung",
    [TR]: "umbuchung,übertrag,uebertrag,eigenes konto,tagesgeld"
  }
};
export const GENERIC = /^(paypal|klarna|sumup|visa|mastercard|girocard|kartenzahlung|lastschrift|sepa)/;
