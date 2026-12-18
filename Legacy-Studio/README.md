# NeatCV

Open NeatCV.html in a browser for the customer gallery. With no phone configured the enquiry action previews a message. No payment is taken. The ₹499 price and one-page writing service are proposed terms. Change price in shop.js and rebuild before advertising.

## Staff trial
Open Studio.html locally on a private computer. This standalone copy has no login. Keep it internal. Select the design code sent in WhatsApp and choose Clear to start a client CV. Load sample or open one of the six NC files to practise. Changing designs retains entered text. Use blank lines between jobs and one line per achievement. Check details against the client's source, remove every sample field and never invent metrics. Save work file downloads editable JSON. Store it in restricted storage. Nothing syncs automatically. Print to PDF in desktop Chrome with A4, no margins, scale 100%, background graphics on and headers off. Inspect the PDF for overflow and check copied text before sending. Only one page is supported. Sample booklet uses a separate renderer so exact spacing varies.

## Hosted version
Install Node.js 24 and in the extracted directory run:

    node server.mjs --setup
    node server.mjs

Save the four generated credentials securely. Setup creates private.json once. Never commit or publish it. Open http://127.0.0.1:3000/ for the public gallery and /staff for browser Basic authentication. Use a private browser window and close it to log out. For deployment reverse proxy only this Node service over HTTPS with login rate limits, block direct static directory access and use persistent secret storage. Never serve the entire folder. No customer database, AI integration or analytics are included.

Set WHATSAPP to one or more comma-separated 12-digit Indian numbers beginning with 91, without plus signs, then restart. One number is selected per browser session when storage is available. Test the recipient and message on Android and iPhone before launch. WhatsApp requires the customer to press Send. Run node server.mjs --build with the same environment to regenerate standalone files.

## Sales reply
“Hi! We can prepare your one-page CV for ₹499. Which role are you applying for? Please share your old CV or your education, work history and skills. A job description helps us tailor the wording. Please leave out Aadhaar, bank details and other sensitive IDs.”

Use standard headings, selectable text and one column. Avoid promises of an ATS score, interviews or guaranteed shortlisting.
