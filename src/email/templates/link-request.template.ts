// Nama dan alamat diisi pengguna, jadi di-escape sebelum masuk HTML.
const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export function linkRequestEmailTemplate(
  rawName: string,
  rawKitchenName: string,
  rawKitchenAddress: string,
  rawRequesterName: string,
  requestsUrl: string,
): string {
  const [name, kitchenName, kitchenAddress, requesterName] = [
    rawName,
    rawKitchenName,
    rawKitchenAddress,
    rawRequesterName,
  ].map(escapeHtml);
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
            <h1 style="margin:0 0 16px;font-size:20px;color:#111827;">Permintaan Terhubung dari Dapur</h1>
            <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#4b5563;">
              Halo ${name},
            </p>
            <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#4b5563;">
              ${requesterName} dari <strong>${kitchenName}</strong> (${kitchenAddress}) ingin menjadikan kamu pemasok dapurnya.
              Kalau kamu setuju, dapur ini bisa melihat produkmu di katalog dan mengirim pesanan kepadamu.
            </p>
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
              <tr>
                <td style="background-color:#15803d;border-radius:6px;">
                  <a href="${requestsUrl}" style="display:inline-block;padding:12px 24px;font-size:14px;color:#ffffff;text-decoration:none;font-weight:bold;">
                    Lihat Permintaan
                  </a>
                </td>
              </tr>
            </table>
            <p style="margin:0;font-size:13px;line-height:1.6;color:#6b7280;">
              Masuk ke PanenHub untuk menerima atau menolak permintaan ini. Tidak ada yang berubah sampai kamu menjawabnya.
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
