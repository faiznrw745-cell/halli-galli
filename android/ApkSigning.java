import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;

class ApkSigning {
    public static void main(String[] args) throws Exception {
        Path dir = Path.of(args[1]);
        byte[] data = Files.readAllBytes(dir.resolve("signed-data.bin"));
        Signature rsa = Signature.getInstance("SHA256withRSA");
        if (args[0].equals("verify")) {
            X509Certificate cert;
            try (InputStream input = Files.newInputStream(dir.resolve("certificate.der"))) {
                cert = (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(input);
            }
            rsa.initVerify(cert);
            rsa.update(data);
            if (!rsa.verify(Files.readAllBytes(dir.resolve("signature.bin"))) ||
                !java.util.Arrays.equals(cert.getPublicKey().getEncoded(),
                                         Files.readAllBytes(dir.resolve("public-key.der")))) {
                throw new IllegalStateException("Invalid APK signing certificate or signature");
            }
            return;
        }
        char[] password = System.getenv("BEL_BUAH_ANDROID_PASSWORD").toCharArray();
        KeyStore store = KeyStore.getInstance("PKCS12");
        try (InputStream input = Files.newInputStream(Path.of(args[2]))) {
            store.load(input, password);
        }
        var cert = store.getCertificate("bel-buah");
        Files.write(dir.resolve("certificate.der"), cert.getEncoded());
        Files.write(dir.resolve("public-key.der"), cert.getPublicKey().getEncoded());
        if (args[0].equals("certificate")) return;
        rsa.initSign((PrivateKey) store.getKey("bel-buah", password));
        rsa.update(data);
        Files.write(dir.resolve("signature.bin"), rsa.sign());
    }
}
