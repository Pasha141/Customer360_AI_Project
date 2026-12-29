export interface RenderedEmailTemplate {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeUrl(rawUrl?: string): string {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed || trimmed === 'MY_APP_URL') return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // ignore invalid URL
  }
  return '';
}

function wrapOliveVintageLayout(params: {
  preheader: string;
  badge: string;
  title: string;
  greeting: string;
  introParagraph: string;
  otp?: string;
  expiresMinutes?: number;
  detailLines?: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  securityNote: string;
}): string {
  const safeUrl = sanitizeUrl(params.ctaUrl);
  const otpBlock = params.otp
    ? `
      <tr>
        <td style="padding: 20px 0 8px 0;" align="center">
          <div style="display:inline-block; background-color:#E9DFC9; border:2px solid #A58A5A; border-radius:10px; padding:16px 28px; text-align:center;">
            <div style="font-size:11px; letter-spacing:1.4px; text-transform:uppercase; color:#76543B; font-weight:700; margin-bottom:6px;">
              One-Time Verification Code
            </div>
            <div style="font-family:'Courier New', Courier, monospace; font-size:32px; font-weight:700; letter-spacing:8px; color:#343B27; line-height:1.2;">
              ${escapeHtml(params.otp)}
            </div>
            ${
              params.expiresMinutes
                ? `<div style="font-size:12px; color:#827968; margin-top:8px;">Expires in <strong>${params.expiresMinutes} minutes</strong>. Never share this code.</div>`
                : ''
            }
          </div>
        </td>
      </tr>
    `
    : '';

  const detailsHtml =
    params.detailLines && params.detailLines.length > 0
      ? `
      <tr>
        <td style="padding: 14px 0 6px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#E9DFC9; border:1px solid #D5C8AF; border-radius:8px;">
            <tr>
              <td style="padding:14px 16px; font-size:13px; line-height:1.6; color:#343126;">
                ${params.detailLines.map((line) => `<div style="margin:2px 0;">&bull; ${escapeHtml(line)}</div>`).join('')}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    `
      : '';

  const ctaHtml =
    safeUrl && params.ctaLabel
      ? `
      <tr>
        <td style="padding: 18px 0 8px 0;" align="center">
          <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer"
             style="display:inline-block; background-color:#343B27; color:#F8F4E9; text-decoration:none; font-size:14px; font-weight:600; padding:12px 26px; border-radius:8px; border:1px solid #A58A5A;">
            ${escapeHtml(params.ctaLabel)}
          </a>
        </td>
      </tr>
    `
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin:0; padding:0; background-color:#E9DFC9; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#343126;">
  <span style="display:none !important; visibility:hidden; opacity:0; color:transparent; height:0; width:0; overflow:hidden;">
    ${escapeHtml(params.preheader)}
  </span>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#E9DFC9; padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px; background-color:#F8F4E9; border:1px solid #D5C8AF; border-radius:12px; overflow:hidden;">
          <tr>
            <td style="background-color:#343B27; padding:22px 28px; border-bottom:3px solid #A58A5A;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <div style="font-family:Georgia, 'Times New Roman', serif; font-size:22px; font-weight:700; color:#F8F4E9; letter-spacing:0.3px;">
                      Customer360 AI
                    </div>
                    <div style="font-size:12px; color:#D5C8AF; margin-top:3px;">
                      RFM Intelligence &amp; Predictive Customer Analytics
                    </div>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block; background-color:#4E563C; color:#F8F4E9; border:1px solid #A58A5A; border-radius:6px; padding:4px 10px; font-size:11px; font-weight:600; text-transform:uppercase; letter-spacing:0.6px;">
                      ${escapeHtml(params.badge)}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:28px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="font-family:Georgia, 'Times New Roman', serif; font-size:21px; font-weight:700; color:#343126; padding-bottom:12px;">
                    ${escapeHtml(params.title)}
                  </td>
                </tr>
                <tr>
                  <td style="font-size:14px; line-height:1.6; color:#343126; padding-bottom:10px;">
                    ${escapeHtml(params.greeting)}
                  </td>
                </tr>
                <tr>
                  <td style="font-size:14px; line-height:1.65; color:#343126;">
                    ${escapeHtml(params.introParagraph)}
                  </td>
                </tr>
                ${otpBlock}
                ${detailsHtml}
                ${ctaHtml}
                <tr>
                  <td style="padding-top:20px; border-top:1px solid #D5C8AF; margin-top:18px; font-size:12px; line-height:1.6; color:#76543B;">
                    <strong>Security Notice:</strong> ${escapeHtml(params.securityNote)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="background-color:#EFE6D2; padding:16px 28px; border-top:1px solid #D5C8AF; font-size:11px; line-height:1.5; color:#827968;">
              Sent by Customer360 AI Workspace Security. This is an automated transactional message; please do not reply with passwords or sensitive customer data.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildWelcomeVerifyOtpEmail(params: {
  fullName: string;
  otp: string;
  expiresMinutes: number;
  appUrl?: string;
}): RenderedEmailTemplate {
  const subject = `Verify your Customer360 AI account (${params.otp})`;
  const html = wrapOliveVintageLayout({
    preheader: `Your Customer360 AI verification code is ${params.otp}. Valid for ${params.expiresMinutes} minutes.`,
    badge: 'Email Verification',
    title: 'Welcome to Customer360 AI',
    greeting: `Hello ${params.fullName},`,
    introParagraph:
      'Thank you for registering with Customer360 AI. Enter the 6-digit verification code below in the verification dialog to activate your private analytics workspace.',
    otp: params.otp,
    expiresMinutes: params.expiresMinutes,
    detailLines: [
      `This verification code expires automatically in ${params.expiresMinutes} minutes.`,
      'Unverified accounts cannot sign in or access isolated datasets.',
    ],
    ctaLabel: 'Open Customer360 AI',
    ctaUrl: params.appUrl,
    securityNote:
      'Customer360 AI support will never ask you for this code. If you did not create an account, you can safely ignore this email.',
  });

  const text = [
    'Customer360 AI - Welcome & Email Verification',
    '',
    `Hello ${params.fullName},`,
    '',
    'Enter this 6-digit verification code to verify your email address and activate your workspace:',
    `Verification Code: ${params.otp}`,
    `Expires in: ${params.expiresMinutes} minutes`,
    params.appUrl ? `Application URL: ${params.appUrl}` : '',
    '',
    'Security Notice: Never share this code with anyone. If you did not register, ignore this message.',
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}

export function buildResendVerifyOtpEmail(params: {
  fullName: string;
  otp: string;
  expiresMinutes: number;
  appUrl?: string;
}): RenderedEmailTemplate {
  const subject = `Your new Customer360 AI verification code (${params.otp})`;
  const html = wrapOliveVintageLayout({
    preheader: `New 6-digit verification code: ${params.otp}. Valid for ${params.expiresMinutes} minutes.`,
    badge: 'New OTP Issued',
    title: 'Fresh Verification Code',
    greeting: `Hello ${params.fullName},`,
    introParagraph:
      'As requested, we issued a new 6-digit email verification code for your Customer360 AI account. Any previously issued verification codes are now invalid.',
    otp: params.otp,
    expiresMinutes: params.expiresMinutes,
    detailLines: [
      `Code valid for ${params.expiresMinutes} minutes.`,
      'Too many incorrect attempts will lock this code and require another resend.',
    ],
    ctaLabel: 'Return to Sign-In & Verify',
    ctaUrl: params.appUrl,
    securityNote:
      'If you did not request a new verification code, please review your account activity after signing in.',
  });

  const text = [
    'Customer360 AI - Fresh Verification Code',
    '',
    `Hello ${params.fullName},`,
    '',
    `Your new 6-digit verification code: ${params.otp}`,
    `Expires in: ${params.expiresMinutes} minutes (any earlier verification codes are now invalid).`,
    params.appUrl ? `Application URL: ${params.appUrl}` : '',
    '',
    'If you did not request this code, ignore this message.',
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}

export function buildPasswordResetOtpEmail(params: {
  fullName: string;
  otp: string;
  expiresMinutes: number;
  appUrl?: string;
}): RenderedEmailTemplate {
  const subject = `Customer360 AI password reset code (${params.otp})`;
  const html = wrapOliveVintageLayout({
    preheader: `Password reset OTP: ${params.otp}. Expires in ${params.expiresMinutes} minutes.`,
    badge: 'Password Recovery',
    title: 'Reset Your Account Password',
    greeting: `Hello ${params.fullName},`,
    introParagraph:
      'We received a request to reset the password for your Customer360 AI account. Enter the 6-digit security code below to verify ownership and set a new password.',
    otp: params.otp,
    expiresMinutes: params.expiresMinutes,
    detailLines: [
      `This reset code expires in ${params.expiresMinutes} minutes and can only be used once.`,
      'Upon completion, all existing active sessions will be signed out immediately.',
    ],
    ctaLabel: 'Open Password Reset',
    ctaUrl: params.appUrl,
    securityNote:
      'If you did not request a password reset, do not share this code—your current password remains unchanged.',
  });

  const text = [
    'Customer360 AI - Password Reset Code',
    '',
    `Hello ${params.fullName},`,
    '',
    `Use this 6-digit code to verify your password reset request: ${params.otp}`,
    `Expires in: ${params.expiresMinutes} minutes.`,
    'Completing a password reset invalidates all existing sessions.',
    params.appUrl ? `Application URL: ${params.appUrl}` : '',
    '',
    'If you did not request a password reset, you can safely ignore this email.',
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}

export function buildPasswordChangedEmail(params: {
  fullName: string;
  timestampIso: string;
  appUrl?: string;
}): RenderedEmailTemplate {
  const subject = 'Customer360 AI password updated';
  const html = wrapOliveVintageLayout({
    preheader: 'Your Customer360 AI password was successfully changed.',
    badge: 'Security Update',
    title: 'Password Changed Confirmation',
    greeting: `Hello ${params.fullName},`,
    introParagraph:
      'This email confirms that the password for your Customer360 AI account has been updated.',
    detailLines: [
      `Completed at (UTC): ${params.timestampIso}`,
      'Active sessions outside your current action have been invalidated for your protection.',
    ],
    ctaLabel: 'Review Account Security',
    ctaUrl: params.appUrl,
    securityNote:
      'If you did not authorize this password change, immediately reset your password and contact your workspace administrator.',
  });

  const text = [
    'Customer360 AI - Password Changed Confirmation',
    '',
    `Hello ${params.fullName},`,
    '',
    `Your Customer360 AI password was updated at ${params.timestampIso} (UTC).`,
    'Other active sessions were invalidated for account protection.',
    params.appUrl ? `Open Account Settings: ${params.appUrl}` : '',
    '',
    'If you did not make this change, reset your password immediately.',
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}

export function buildChangeEmailOtpEmail(params: {
  fullName: string;
  newEmail: string;
  otp: string;
  expiresMinutes: number;
  appUrl?: string;
}): RenderedEmailTemplate {
  const subject = `Confirm your new email address (${params.otp})`;
  const html = wrapOliveVintageLayout({
    preheader: `Confirm email change to ${params.newEmail} using code ${params.otp}.`,
    badge: 'Email Change OTP',
    title: 'Verify Your New Email Address',
    greeting: `Hello ${params.fullName},`,
    introParagraph: `We received a request to update your Customer360 AI account email to ${params.newEmail}. Enter the 6-digit code below in Account Settings to confirm ownership.`,
    otp: params.otp,
    expiresMinutes: params.expiresMinutes,
    detailLines: [
      `Target new email: ${params.newEmail}`,
      `This OTP expires in ${params.expiresMinutes} minutes.`,
    ],
    ctaLabel: 'Return to Account Settings',
    ctaUrl: params.appUrl,
    securityNote:
      'Your email address will not change until this OTP is verified. If you did not request this, change your password right away.',
  });

  const text = [
    'Customer360 AI - Verify New Email Address',
    '',
    `Hello ${params.fullName},`,
    '',
    `New email requested: ${params.newEmail}`,
    `Verification Code: ${params.otp}`,
    `Expires in: ${params.expiresMinutes} minutes.`,
    '',
    'If you did not request this email change, ignore this message and secure your password.',
  ].join('\n');

  return { subject, html, text };
}

export function buildEmailChangedEmail(params: {
  fullName: string;
  newEmail: string;
  timestampIso: string;
  appUrl?: string;
}): RenderedEmailTemplate {
  const subject = 'Customer360 AI email address updated';
  const html = wrapOliveVintageLayout({
    preheader: `Your Customer360 AI primary email is now ${params.newEmail}.`,
    badge: 'Email Updated',
    title: 'Email Address Changed Confirmation',
    greeting: `Hello ${params.fullName},`,
    introParagraph: `Your verified Customer360 AI primary login email has been updated to ${params.newEmail}.`,
    detailLines: [
      `New primary email: ${params.newEmail}`,
      `Updated at (UTC): ${params.timestampIso}`,
    ],
    ctaLabel: 'Open Customer360 AI',
    ctaUrl: params.appUrl,
    securityNote:
      'Use your updated email address for future sign-ins and password recovery.',
  });

  const text = [
    'Customer360 AI - Email Address Updated',
    '',
    `Hello ${params.fullName},`,
    '',
    `Your primary Customer360 AI email was updated to ${params.newEmail} at ${params.timestampIso} (UTC).`,
    params.appUrl ? `Application URL: ${params.appUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}

export function buildSecurityNotificationEmail(params: {
  fullName: string;
  headline: string;
  message: string;
  timestampIso: string;
  appUrl?: string;
}): RenderedEmailTemplate {
  const subject = `Customer360 AI Security Alert: ${params.headline}`;
  const html = wrapOliveVintageLayout({
    preheader: params.headline,
    badge: 'Security Alert',
    title: params.headline,
    greeting: `Hello ${params.fullName},`,
    introParagraph: params.message,
    detailLines: [`Event timestamp (UTC): ${params.timestampIso}`],
    ctaLabel: 'Manage Active Sessions',
    ctaUrl: params.appUrl,
    securityNote:
      'If you do not recognize this security event, revoke unknown sessions and update your password immediately in Account Settings.',
  });

  const text = [
    `Customer360 AI Security Alert: ${params.headline}`,
    '',
    `Hello ${params.fullName},`,
    '',
    params.message,
    `Timestamp (UTC): ${params.timestampIso}`,
    params.appUrl ? `Manage Sessions: ${params.appUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}
