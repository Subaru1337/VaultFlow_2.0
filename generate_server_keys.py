import os
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives import serialization
import json
import base64

def int_to_base64url(n):
    # Convert integer to a 32-byte exact array (for P-256)
    b = n.to_bytes(32, byteorder='big')
    # URL safe base64 without padding
    return base64.urlsafe_b64encode(b).decode('utf-8').rstrip('=')

def generate_keys():
    # 1. Generate an ECDSA Private Key using P-256 (SECP256R1)
    private_key = ec.generate_private_key(ec.SECP256R1())

    # 2. Extract strictly private part as PEM (for Python backend)
    private_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption()
    )

    # 3. Extract public part as JWK (for Next.js frontend WebCrypto API)
    public_key = private_key.public_key()
    public_numbers = public_key.public_numbers()

    jwk = {
        "kty": "EC",
        "crv": "P-256",
        "x": int_to_base64url(public_numbers.x),
        "y": int_to_base64url(public_numbers.y),
        "ext": True
    }

    # Print out nicely so the user/script can insert them into .env
    print("\n--- SERVER_SIGNING_PRIVATE_KEY_PEM (Add to VaultFlow_2.0 Backend .env) ---")
    print(private_pem.decode('utf-8').replace("\n", "\\n"))  # Single line for .env

    print("\n--- NEXT_PUBLIC_SERVER_VERIFY_KEY (Add to frontend/.env or frontend/.env.local) ---")
    print(json.dumps(jwk))
    print("\n")

if __name__ == "__main__":
    generate_keys()
