export function forgotPasswordEmailTemplate(resetUrl: string): string {
  return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f7;padding:32px 0;font-family:Arial,Helvetica,sans-serif;">
  <tr>
    <td align="center">
      <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;">
        <tr>
          <td style="background-color:#15803d;padding:24px 32px;">
            <span style="color:#ffffff;font-size:20px;font-weight:bold;">🌾 PanenHub</span>
            <div style="color:#dcfce7;font-size:12px;margin-top:4px;">
              Menghubungkan Tengkulak dengan Dapur MBG
            </div>
          </td>
        </tr>
        <tr>
          <td style="padding:32px;">
            <h1 style="margin:0 0 16px;font-size:20px;color:#111827;">Lupa Password?</h1>
            <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#4b5563;">
              Halo,
            </p>
            <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#4b5563;">
              Kami menerima permintaan untuk mereset password akun PanenHub kamu. Klik tombol di
              bawah ini untuk membuat password baru. Link ini hanya berlaku selama
              <strong>15 menit</strong>.
            </p>
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
              <tr>
                <td style="background-color:#15803d;border-radius:6px;">
                  <a href="${resetUrl}" style="display:inline-block;padding:12px 24px;font-size:14px;color:#ffffff;text-decoration:none;font-weight:bold;">
                    Reset Password
                  </a>
                </td>
              </tr>
            </table>
            <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#6b7280;">
              Kalau tombolnya tidak bisa diklik, salin dan tempel link berikut ke browser kamu:<br />
              <a href="${resetUrl}" style="color:#15803d;word-break:break-all;">${resetUrl}</a>
            </p>
            <p style="margin:0;font-size:13px;line-height:1.6;color:#6b7280;">
              Kalau kamu tidak merasa meminta reset password, abaikan saja email ini — password
              kamu tidak akan berubah.
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 32px;background-color:#f9fafb;border-top:1px solid #e5e7eb;">
            <p style="margin:0;font-size:12px;color:#9ca3af;">
              Email otomatis dari PanenHub. Mohon tidak membalas email ini.
            </p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
`;
}
