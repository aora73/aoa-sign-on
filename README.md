# AOA Sign-on

Course sign-on and waiver for Australian Offroad Academy. Participants sign on a touch screen. Each sign-on is saved on the device and, once connected, written to two tabs in a Google Sheet: Attendance and Waivers. Both tabs keep the session details and the signature.

## Run

```bash
npm install
npm run dev
```

The app is served at http://127.0.0.1:8080.

## Google Sheet

1. Create a Google Sheet and open Extensions → Apps Script from that sheet.
2. On the Sheet tab of this app, tap Copy script and paste it over the sample code.
3. Deploy → New deployment → Web app. Execute as you. Who has access: Anyone.
4. Paste the web app URL ending in `/exec` into the Sheet tab and test the connection.
