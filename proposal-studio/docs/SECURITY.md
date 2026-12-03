# Security and data handling

The authoring web app is a static client. Project text, logo decoding, PDF generation and ZIP creation take place on the device. The application has no backend project database, account system, analytics, or uploads. The browser stores one draft in local storage. Export an editable source file before clearing browser data or changing device.

Only import files from sources you expect. Project files are bounded and validated, supported logo files are rasterized, project text is escaped in HTML, and the preview runs in a sandboxed iframe. Exported PDF links accept HTTPS only. Each export is self-contained, so anyone who receives the kit can read its contents. For confidential delivery use a customer-approved access-controlled service.

Android uses an allowlisted HTTPS-shaped local origin served from APK assets. It requires no Internet or storage permissions. File selection and saving use Android's system picker, with native export messages limited to the studio origin. Android backup, cleartext loading, and remote navigation are disabled. WebView debugging is available only in debuggable development builds. A temporary staged export is kept in app-private cache until the system save dialog returns.

For a self-hosted website, place the static directory behind HTTPS. Use the security response headers in serve.mjs as a baseline for a reverse proxy. Keep the server loopback-only when using it personally. The GitHub Pages route serves the studio interface and an illustrative sample. Put customer exports on hosting that enforces the access policy you agreed with the customer.

Keep release-signing credentials in a private vault, with a tested backup. Store them separately from source archives, APKs, workflow output, and client kits. Run npm audit, Android lint, an APK signature check, and target-device review before each distribution.
