# Security Policy

## Supported Versions
| Version | Supported |
| ------- | --------- |
| `1.0.x` (main) | Yes |

## Reporting a Vulnerability
If you discover a security vulnerability in **CriSco** (authentication bypass, API exposure, privilege escalation, or credential leakage), please report it responsibly:

- **Do not** open a public GitHub issue for security vulnerabilities.
- Email **ashmitpatil2006@gmail.com** with:
  - A clear description of the vulnerability and impact.
  - Steps to reproduce or a minimal proof of concept.
- Reports are reviewed promptly, and confirmed fixes will be patched and disclosed responsibly.

## Repository Hygiene
- Production secrets (`FIREBASE_WEB_API_KEY`, `JWT_SECRET`, SMTP keys, Android keystores) must stay in environment variables or untracked `.env` files — never committed to Git.
