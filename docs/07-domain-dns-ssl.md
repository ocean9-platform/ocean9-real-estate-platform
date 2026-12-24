# 07 Domain, DNS and SSL

Goal: visitors type `https://yourdomain.in` and reach the site securely.

## 1. Choose and buy a domain

- Buy from a registrar (GoDaddy, Namecheap, Cloudflare Registrar, BigRock and others). `.in` and `.com` are both fine.
- Register it in **the company's name**, with a company email as the owner contact, and turn on **auto-renew** and the registrar's account two-factor login. Losing a domain is a business risk.
- The brand in the designs is "Ocean@9". The `@` can't be used in a domain, so pick something like `ocean9.in` or `oceanatnine.com`. **The final name is your decision.** Check availability and trademark first.

## 2. Point it at your server

You need the server's public IP address (see [06](06-deployment-hosting.md)). In the registrar's DNS settings (or at Cloudflare/Route 53 if you use them for DNS) add:

| Type | Name / Host | Value | TTL |
|---|---|---|---|
| A | `@` (the bare domain) | `<server IPv4>` | 300 (5 min) while setting up, raise later |
| A | `www` | `<server IPv4>` | 300 |
| AAAA | `@` and `www` | `<server IPv6>` | only if your server has IPv6 |

The included `Caddyfile` redirects `www.yourdomain` to `yourdomain` permanently, so both work.

If you use Cloudflare, set the records to **DNS only (grey cloud)** until HTTPS works. You can turn the proxy on afterwards with SSL mode "Full (strict)".

## 3. Wait, then verify DNS

DNS changes take minutes to a few hours.

```bash
dig +short yourdomain.in          # should print your server IP
dig +short www.yourdomain.in
```

Or use https://dnschecker.org. Do not start the stack until `yourdomain.in` resolves to the server, otherwise certificate issuance fails.

## 4. HTTPS certificate: automatic

Caddy requests a free Let's Encrypt certificate **the first time it starts** with `DOMAIN` and `ACME_EMAIL` set, and renews it before expiry. You do nothing, provided:

- ports **80 and 443** are open on the server firewall and the provider's firewall (80 is needed for the validation),
- the DNS A record points at this server.

Certificates are stored in the `caddy-data` volume. Don't delete that volume (Let's Encrypt limits how many certificates a domain can request per week).

HTTP is redirected to HTTPS automatically. The Caddyfile also sends an HSTS header, which tells browsers to use HTTPS only. **Make sure HTTPS works before leaving it on**, because browsers remember HSTS.

If it fails: `docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production logs caddy`. The usual causes are DNS not yet pointing at the server, a closed port 80/443, or a typo in `DOMAIN`.

## 5. Verify

| Check | How |
|---|---|
| Site loads over HTTPS | Open `https://yourdomain.in` and look for the padlock |
| API healthy | `curl https://yourdomain.in/api/health` returns `{"ok":true,...}` |
| HTTP redirects | `curl -I http://yourdomain.in` shows `301` or `308` to https |
| www redirects | `curl -I https://www.yourdomain.in` redirects to the bare domain |
| Certificate grade | https://www.ssllabs.com/ssltest/ (aim for A or A+) |
| Installable PWA | On a phone, the browser offers "Add to Home Screen" |

## 6. Email (when you add it)

This build sends no email yet. When you add transactional email (notifications are P2), set these DNS records so mail isn't marked as spam. Your email provider gives exact values:

| Record | Purpose |
|---|---|
| SPF (TXT on `@`) | Which servers may send for your domain |
| DKIM (TXT, name from provider) | Signs your messages |
| DMARC (TXT on `_dmarc`) | Policy for failures, start with `p=none` then tighten |

## 7. Optional: separate hostnames

The default is one address for everything, which is simplest. If you later want `app.yourdomain.in` for the console or `api.yourdomain.in` for the API: add the DNS records, add a block for each name in the `Caddyfile`, build the website with `VITE_API_URL`, and add every website origin to `CORS_ORIGIN` (comma separated).

## 8. Search engines and launch

- Add `https://yourdomain.in/sitemap.xml` and a `robots.txt` (not generated yet, see the SEO note in [05](05-frontend.md)).
- Register the site in Google Search Console.
- Keep the staff sign-in page out of search results by adding `Disallow: /staff` and `Disallow: /console` to `robots.txt`.
