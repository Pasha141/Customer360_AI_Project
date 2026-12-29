import { Resend } from 'resend';
import nodemailer from 'nodemailer';
import { type RenderedEmailTemplate } from './emailTemplates.ts';

export interface EmailSendResult {
  delivered: boolean;
  messageId?: string;
  error?: string;
  code?: 'EMAIL_SERVICE_UNCONFIGURED' | 'EMAIL_DELIVERY_FAILED';
}

export type EmailPurpose =
  | 'registration_otp'
  | 'verification_resend_otp'
  | 'password_reset_otp'
  | 'password_changed'
  | 'password_updated'
  | 'email_change_otp'
  | 'email_changed'
  | 'account_email_changed_alert'
  | 'sessions_revoked_alert';

export interface EmailService {
  isConfigured(): boolean;
  getConfigError(): string | null;
  verifyConnection?(): Promise<{ verified: boolean; error?: string }>;
  sendTemplate(
    to: string,
    template: RenderedEmailTemplate,
    purpose?: EmailPurpose
  ): Promise<EmailSendResult>;
}

export interface ResendEmailMessage {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
}

export interface ResendSender {
  send: (payload: ResendEmailMessage) => Promise<{ id?: string; error?: string }>;
}

export interface ResendConfigurationDiagnostics {
  environment: string;
  apiKeyPresent: boolean;
  apiKeyFormatValid: boolean;
  apiKeySource: 'runtime_environment' | 'dotenv_file' | 'unset';
  emailFromPresent: boolean;
  senderDomain: string | null;
  senderIsRestrictedTestDomain: boolean;
  testRecipientConfigured: boolean;
  emailConfigured: boolean;
}

export interface EmailConfigurationDiagnostics {
  environment: string;
  provider: 'gmail' | 'resend' | 'unsupported';
  emailConfigured: boolean;
  emailFromPresent: boolean;
  resendApiKeyPresent: boolean;
  gmailUsernameConfigured: boolean;
  gmailAppPasswordConfigured: boolean;
  smtpPort: number | null;
  configurationValid: boolean;
}

export interface GmailSmtpTransportOptions {
  host: 'smtp.gmail.com';
  port: 465 | 587;
  secure: boolean;
  requireTLS?: boolean;
  connectionTimeout: number;
  greetingTimeout: number;
  socketTimeout: number;
  auth: {
    user: string;
    pass: string;
  };
}

export interface GmailSmtpTransport {
  sendMail: (
    message: ResendEmailMessage
  ) => Promise<{ messageId?: string; accepted?: unknown[] }>;
  verify?: () => Promise<boolean>;
  close?: () => void;
}

export type GmailTransportFactory = (
  options: GmailSmtpTransportOptions
) => GmailSmtpTransport;

export interface GmailEmailService extends EmailService {
  verifyConnection(): Promise<{ verified: boolean; error?: string }>;
}

const PLACEHOLDER_API_KEYS = new Set([
  'MY_RESEND_API_KEY',
  'RESEND_API_KEY',
  'YOUR_RESEND_API_KEY',
  're_xxxxxxxxx',
]);

const PLACEHOLDER_FROM_VALUES = new Set([
  'MY_EMAIL_FROM',
  'EMAIL_FROM',
  'YOUR_EMAIL_FROM',
  'noreply@yourdomain.com',
]);
const PLACEHOLDER_GMAIL_VALUES = new Set([
  'MY_GMAIL_USER',
  'GMAIL_USER',
  'YOUR_GMAIL_USER',
  'MY_GMAIL_APP_PASSWORD',
  'GMAIL_APP_PASSWORD',
  'YOUR_GMAIL_APP_PASSWORD',
]);
const DEFAULT_GMAIL_SMTP_PORT = 465;
const DEFAULT_GMAIL_SMTP_TIMEOUT_MS = 20000;

function readCleanEnv(name: string): string {
  return (process.env[name] ?? '').trim();
}

function getSenderAddress(from: string): string {
  const bracketedAddress = /<([^>]+)>/.exec(from)?.[1];
  return (bracketedAddress ?? from).trim();
}

function normalizeEmailAddress(email: string): string {
  return email.trim().toLowerCase();
}

function isValidEmailAddress(email: string): boolean {
  return email.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email);
}

function readFromAddress(from: string): string | null {
  const trimmed = from.trim();
  if (/[\r\n]/.test(trimmed)) return null;
  const bracketed = /^([^<>]*)<([^<>]+)>$/.exec(trimmed);
  const address = (bracketed?.[2] ?? trimmed).trim();
  return isValidEmailAddress(address) ? address : null;
}

function readGmailSmtpPort(): 465 | 587 | null {
  const raw = readCleanEnv('GMAIL_SMTP_PORT');
  if (!raw) return DEFAULT_GMAIL_SMTP_PORT;
  const port = Number(raw);
  return Number.isInteger(port) && (port === 465 || port === 587) ? port : null;
}

function getGmailConfiguration():
  | { options: GmailSmtpTransportOptions; from: string }
  | { error: string } {
  const user = readCleanEnv('GMAIL_USER');
  const appPassword = readCleanEnv('GMAIL_APP_PASSWORD').replace(/\s/g, '');
  const from = readCleanEnv('EMAIL_FROM');
  const senderAddress = readFromAddress(from);
  const smtpPort = readGmailSmtpPort();
  const timeoutRaw = readCleanEnv('GMAIL_SMTP_TIMEOUT_MS');
  const timeoutMs = timeoutRaw ? Number(timeoutRaw) : DEFAULT_GMAIL_SMTP_TIMEOUT_MS;

  if (!user || PLACEHOLDER_GMAIL_VALUES.has(user)) {
    return { error: 'Gmail SMTP is not configured (missing GMAIL_USER).' };
  }
  if (!isValidEmailAddress(user)) {
    return { error: 'Gmail SMTP is not configured (invalid GMAIL_USER).' };
  }
  if (!appPassword || PLACEHOLDER_GMAIL_VALUES.has(readCleanEnv('GMAIL_APP_PASSWORD'))) {
    return { error: 'Gmail SMTP is not configured (missing GMAIL_APP_PASSWORD).' };
  }
  if (!from || !senderAddress) {
    return { error: 'Gmail SMTP is not configured (missing or invalid EMAIL_FROM).' };
  }
  if (normalizeEmailAddress(senderAddress) !== normalizeEmailAddress(user)) {
    return { error: 'Gmail SMTP EMAIL_FROM must match GMAIL_USER.' };
  }
  if (smtpPort === null) {
    return { error: 'Gmail SMTP port must be 465 or 587.' };
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120000) {
    return { error: 'Gmail SMTP timeout must be between 1000 and 120000 milliseconds.' };
  }

  return {
    from,
    options: {
      host: 'smtp.gmail.com',
      port: smtpPort,
      secure: smtpPort === 465,
      ...(smtpPort === 587 ? { requireTLS: true } : {}),
      connectionTimeout: timeoutMs,
      greetingTimeout: timeoutMs,
      socketTimeout: timeoutMs,
      auth: { user, pass: appPassword },
    },
  };
}

function createNodemailerTransport(options: GmailSmtpTransportOptions): GmailSmtpTransport {
  const transporter = nodemailer.createTransport(options);
  return {
    sendMail: async (message) => {
      const result = await transporter.sendMail(message);
      return { messageId: result.messageId, accepted: result.accepted };
    },
    verify: async () => Boolean(await transporter.verify()),
    close: () => transporter.close(),
  };
}

function smtpFailureCategory(error: unknown): 'authentication' | 'timeout' | 'delivery' {
  const fields =
    typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : {};
  const code = typeof fields.code === 'string' ? fields.code.toUpperCase() : '';
  const responseCode = typeof fields.responseCode === 'number' ? fields.responseCode : 0;
  if (code === 'EAUTH' || responseCode === 535) return 'authentication';
  if (['ETIMEDOUT', 'ESOCKET', 'ETIMEOUT'].includes(code)) return 'timeout';
  return 'delivery';
}

export function getResendConfigurationDiagnostics(params: {
  environment: string;
  apiKeySource: ResendConfigurationDiagnostics['apiKeySource'];
}): ResendConfigurationDiagnostics {
  const apiKey = readCleanEnv('RESEND_API_KEY');
  const from = readCleanEnv('EMAIL_FROM');
  const testRecipient = normalizeEmailAddress(readCleanEnv('RESEND_TEST_RECIPIENT'));
  const senderAddress = getSenderAddress(from);
  const senderDomain = senderAddress.includes('@')
    ? senderAddress.split('@').pop()?.toLowerCase() || null
    : null;

  return {
    environment: params.environment,
    apiKeyPresent: Boolean(apiKey),
    apiKeyFormatValid: /^re_[A-Za-z0-9_-]+$/.test(apiKey) && !PLACEHOLDER_API_KEYS.has(apiKey),
    apiKeySource: params.apiKeySource,
    emailFromPresent: Boolean(from),
    senderDomain,
    senderIsRestrictedTestDomain: /@resend\.dev$/i.test(senderAddress),
    testRecipientConfigured: isValidEmailAddress(testRecipient),
    emailConfigured: createResendEmailService().isConfigured(),
  };
}

export function getEmailConfigurationDiagnostics(params: {
  environment: string;
}): EmailConfigurationDiagnostics {
  const configuredProvider = readCleanEnv('EMAIL_PROVIDER').toLowerCase() || 'resend';
  const provider =
    configuredProvider === 'gmail' || configuredProvider === 'resend'
      ? configuredProvider
      : 'unsupported';
  const emailConfigured = provider !== 'unsupported' && createEmailService().isConfigured();

  return {
    environment: params.environment,
    provider,
    emailConfigured,
    emailFromPresent: Boolean(readCleanEnv('EMAIL_FROM')),
    resendApiKeyPresent: provider === 'resend' && Boolean(readCleanEnv('RESEND_API_KEY')),
    gmailUsernameConfigured: provider === 'gmail' && Boolean(readCleanEnv('GMAIL_USER')),
    gmailAppPasswordConfigured:
      provider === 'gmail' && Boolean(readCleanEnv('GMAIL_APP_PASSWORD')),
    smtpPort: provider === 'gmail' ? readGmailSmtpPort() : null,
    configurationValid: emailConfigured,
  };
}

function sanitizeDiagnostic(value: string): string {
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[redacted-email]')
    .replace(/\b\d{6}\b/g, '[redacted-code]')
    .replace(/\bre_[A-Za-z0-9_-]+\b/gi, '[redacted-key]')
    .replace(/\b(Bearer\s+)\S+/gi, '$1[redacted]')
    .replace(/\b(api[_ -]?key|password|token)\s*[:=]\s*\S+/gi, '$1=[redacted]')
    .slice(0, 300);
}

function getProviderErrorDetails(error: unknown): {
  message: string;
  name?: string;
  code?: string;
  statusCode?: number;
} {
  const fields =
    typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : {};
  const rawMessage =
    typeof error === 'string'
      ? error
      : typeof fields.message === 'string'
        ? fields.message
        : 'Email provider request failed.';

  return {
    message: sanitizeDiagnostic(rawMessage),
    ...(typeof fields.name === 'string' ? { name: sanitizeDiagnostic(fields.name) } : {}),
    ...(typeof fields.code === 'string' ? { code: sanitizeDiagnostic(fields.code) } : {}),
    ...(typeof fields.statusCode === 'number' ? { statusCode: fields.statusCode } : {}),
  };
}

function isResendConfigurationRejection(error: unknown): boolean {
  const fields =
    typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : {};
  const statusCode =
    typeof fields.statusCode === 'number'
      ? fields.statusCode
      : typeof fields.status === 'number'
        ? fields.status
        : undefined;
  const message =
    typeof error === 'string'
      ? error
      : typeof fields.message === 'string'
        ? fields.message
        : '';
  const addressRestriction =
    /(sender|domain).{0,80}(unverified|not verified|verify|not authorized|unauthorized|not allowed)|verify.{0,80}domain|(?:recipient|test email).{0,80}(restricted|not allowed|not verified|only)|only.{0,80}(testing email|verified email)|other recipients/i;

  return (
    statusCode === 401 ||
    statusCode === 403 ||
    statusCode === 422 ||
    addressRestriction.test(message)
  );
}

function resendFailureResult(error: unknown): EmailSendResult {
  const configurationRejected = isResendConfigurationRejection(error);
  return {
    delivered: false,
    code: configurationRejected ? 'EMAIL_SERVICE_UNCONFIGURED' : 'EMAIL_DELIVERY_FAILED',
    error: configurationRejected
      ? 'Resend rejected the sender or recipient. Verify the sender domain and recipient eligibility in Resend. No alternate recipient was used.'
      : 'Unable to send email right now. Please try again later.',
  };
}

export function getAppUrl(): string {
  const raw = readCleanEnv('APP_URL');
  if (!raw || raw === 'MY_APP_URL') return '';
  return raw;
}

export function createResendEmailService(customSender?: ResendSender): EmailService {
  const validateConfig = ():
    | { apiKey: string; from: string; testRecipient?: string }
    | { error: string } => {
    const apiKey = readCleanEnv('RESEND_API_KEY');
    const from = readCleanEnv('EMAIL_FROM');

    let testRecipient: string | undefined;
    if (/@resend\.dev$/i.test(getSenderAddress(from))) {
      const senderAddress = normalizeEmailAddress(getSenderAddress(from));
      if (senderAddress !== 'onboarding@resend.dev') {
        return { error: 'Resend test mode only supports the onboarding@resend.dev sender.' };
      }

      testRecipient = normalizeEmailAddress(readCleanEnv('RESEND_TEST_RECIPIENT'));
      if (!isValidEmailAddress(testRecipient)) {
        return {
          error:
            'Resend test mode requires RESEND_TEST_RECIPIENT to be the verified email address on your Resend account.',
        };
      }

    }

    if (customSender) {
      return {
        apiKey: apiKey || 'custom-transport',
        from: from || 'noreply@customer360.local',
        ...(testRecipient ? { testRecipient } : {}),
      };
    }

    if (!apiKey || PLACEHOLDER_API_KEYS.has(apiKey)) {
      return {
        error:
          'Transactional email is not configured (missing RESEND_API_KEY). Add a valid Resend API key in environment secrets to send verification and recovery emails.',
      };
    }

    if (!from || PLACEHOLDER_FROM_VALUES.has(from) || !from.includes('@')) {
      return {
        error:
          'Transactional email sender is not configured (missing or invalid EMAIL_FROM). Configure a verified sender address (for example "Customer360 AI <no-reply@yourdomain.com>").',
      };
    }

    return {
      apiKey,
      from,
      ...(testRecipient ? { testRecipient } : {}),
    };
  };

  return {
    isConfigured(): boolean {
      return 'apiKey' in validateConfig();
    },

    getConfigError(): string | null {
      const cfg = validateConfig();
      return 'error' in cfg ? cfg.error : null;
    },

    async sendTemplate(
      to: string,
      template: RenderedEmailTemplate,
      purpose: EmailPurpose = 'password_changed'
    ): Promise<EmailSendResult> {
      const cfg = validateConfig();
      if ('error' in cfg) {
        return {
          delivered: false,
          code: 'EMAIL_SERVICE_UNCONFIGURED',
          error: cfg.error,
        };
      }

      if (
        cfg.testRecipient &&
        normalizeEmailAddress(to) !== cfg.testRecipient
      ) {
        return {
          delivered: false,
          code: 'EMAIL_SERVICE_UNCONFIGURED',
          error:
            'Resend test mode can only send to the explicitly configured verified Resend account email.',
        };
      }

      if (customSender) {
        try {
          const customRes = await customSender.send({
            from: cfg.from,
            to: [to],
            subject: template.subject,
            html: template.html,
            text: template.text,
          });
          if (customRes.error || !customRes.id) {
            const details = getProviderErrorDetails(
              customRes.error || 'Email provider did not confirm the message.'
            );
            console.error('[Customer360 Email] Delivery rejected', {
              provider: 'custom',
              purpose,
              ...details,
            });
            return resendFailureResult(customRes.error);
          }
          console.info('[Customer360 Email] Provider accepted email', {
            provider: 'custom',
            purpose,
            messageId: customRes.id,
          });
          return { delivered: true, messageId: customRes.id };
        } catch (err) {
          console.error('[Customer360 Email] Transport exception', {
            provider: 'custom',
            purpose,
            ...getProviderErrorDetails(err),
          });
          return resendFailureResult(err);
        }
      }

      try {
        const resend = new Resend(cfg.apiKey);
        const { data, error } = await resend.emails.send({
          from: cfg.from,
          to: [to],
          subject: template.subject,
          html: template.html,
          text: template.text,
        });

        if (error || !data?.id) {
          const details = getProviderErrorDetails(
            error || 'Resend did not return an email ID for the accepted request.'
          );
          console.error('[Customer360 Email] Delivery rejected', {
            provider: 'resend',
            purpose,
            ...details,
          });
          return resendFailureResult(error);
        }

        console.info('[Customer360 Email] Provider accepted email', {
          provider: 'resend',
          purpose,
          messageId: data.id,
        });
        return {
          delivered: true,
          messageId: data.id,
        };
      } catch (err) {
        console.error('[Customer360 Email] Transport exception', {
          provider: 'resend',
          purpose,
          ...getProviderErrorDetails(err),
        });
        return resendFailureResult(err);
      }
    },
  };
}

export function createGmailEmailService(
  transportFactory: GmailTransportFactory = createNodemailerTransport
): GmailEmailService {
  let transport: GmailSmtpTransport | null = null;
  let transportOptionsKey = '';

  const getTransport = (options: GmailSmtpTransportOptions): GmailSmtpTransport => {
    const key = JSON.stringify(options);
    if (!transport || key !== transportOptionsKey) {
      transport?.close?.();
      transport = transportFactory(options);
      transportOptionsKey = key;
    }
    return transport;
  };

  return {
    isConfigured(): boolean {
      return 'options' in getGmailConfiguration();
    },

    getConfigError(): string | null {
      const config = getGmailConfiguration();
      return 'error' in config ? config.error : null;
    },

    async verifyConnection(): Promise<{ verified: boolean; error?: string }> {
      const config = getGmailConfiguration();
      if ('error' in config) return { verified: false, error: config.error };
      try {
        const verified = await getTransport(config.options).verify?.();
        return verified
          ? { verified: true }
          : { verified: false, error: 'Gmail SMTP connection could not be verified.' };
      } catch (error) {
        console.error('[Customer360 Email] SMTP verification failed', {
          provider: 'gmail',
          failure: smtpFailureCategory(error),
        });
        return {
          verified: false,
          error: 'Gmail SMTP connection or authentication could not be verified.',
        };
      }
    },

    async sendTemplate(
      to: string,
      template: RenderedEmailTemplate,
      purpose: EmailPurpose = 'password_changed'
    ): Promise<EmailSendResult> {
      const config = getGmailConfiguration();
      if ('error' in config) {
        return {
          delivered: false,
          code: 'EMAIL_SERVICE_UNCONFIGURED',
          error: config.error,
        };
      }

      try {
        const result = await getTransport(config.options).sendMail({
          from: config.from,
          to: [to],
          subject: template.subject,
          html: template.html,
          text: template.text,
        });
        if (!result.messageId || !result.accepted?.length) {
          console.error('[Customer360 Email] SMTP delivery was not acknowledged', {
            provider: 'gmail',
            purpose,
          });
          return {
            delivered: false,
            code: 'EMAIL_DELIVERY_FAILED',
            error: 'Unable to send email right now. Please try again later.',
          };
        }
        console.info('[Customer360 Email] SMTP accepted email', {
          provider: 'gmail',
          purpose,
        });
        return { delivered: true, messageId: result.messageId };
      } catch (error) {
        console.error('[Customer360 Email] SMTP delivery failed', {
          provider: 'gmail',
          purpose,
          failure: smtpFailureCategory(error),
        });
        return {
          delivered: false,
          code: 'EMAIL_DELIVERY_FAILED',
          error: 'Unable to send email right now. Please try again later.',
        };
      }
    },
  };
}

export function createEmailService(options: {
  resendSender?: ResendSender;
  gmailTransportFactory?: GmailTransportFactory;
} = {}): EmailService {
  const provider = readCleanEnv('EMAIL_PROVIDER').toLowerCase() || 'resend';
  if (provider === 'resend') {
    return createResendEmailService(options.resendSender);
  }
  if (provider === 'gmail') {
    return createGmailEmailService(options.gmailTransportFactory);
  }

  const error = 'Unsupported EMAIL_PROVIDER. Set EMAIL_PROVIDER=gmail or EMAIL_PROVIDER=resend.';
  return {
    isConfigured: () => false,
    getConfigError: () => error,
    async sendTemplate(): Promise<EmailSendResult> {
      return { delivered: false, code: 'EMAIL_SERVICE_UNCONFIGURED', error };
    },
  };
}
