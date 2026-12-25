# Sikkerhet

## Melde fra om en sårbarhet

Ikke opprett en offentlig sak. Bruk **Security → Report a vulnerability** på GitHub-siden til prosjektet, så går meldingen bare til vedlikeholderen.

Beskriv hva du fant, hvordan det kan gjenskapes og hva det gir tilgang til. Ikke legg ved ekte data fra andres installasjoner. Prosjektet vedlikeholdes på fritiden, så svar kan ta noen dager.

Bare nyeste versjon på `main` får rettelser.

## Hva du selv har ansvar for

- Kjør appen bak HTTPS. Den lytter bare på `127.0.0.1` som standard.
- Hold `.env` hemmelig, og ta vare på `APP_SECRET`.
- Oppdater jevnlig, og ta backup før du oppdaterer.
