import { Injectable } from '@angular/core';
import { JSEncrypt } from 'jsencrypt';
import * as CryptoJS from 'crypto-js';

@Injectable({
  providedIn: 'root'
})
export class EncryptionService {

  private crypt = new JSEncrypt({ default_key_size: "2048" });

  constructor() { }

  // Generate a new public/private key pair
  generateKeys(): { publicKey: string, privateKey: string } {
    const privateKey = this.crypt.getPrivateKey();
    const publicKey = this.crypt.getPublicKey();
    return { publicKey, privateKey };
  }

  // Store the user's private key securely in local storage
  storePrivateKey(privateKey: string) {
    localStorage.setItem('privateKey', privateKey);
  }

  // Retrieve the user's private key from local storage
  getPrivateKey(): string | null {
    return localStorage.getItem('privateKey');
  }

  // Encrypt a symmetric key with a public RSA key
  encryptSymmetricKey(symmetricKey: string, publicKey: string): string | false {
    const rsaEncrypt = new JSEncrypt();
    rsaEncrypt.setPublicKey(publicKey);
    return rsaEncrypt.encrypt(symmetricKey);
  }

  // Decrypt a symmetric key with the user's private RSA key
  decryptSymmetricKey(encryptedKey: string): string | false {
    const privateKey = this.getPrivateKey();
    if (!privateKey) {
      console.error('Private key not found for decryption.');
      return false;
    }
    const rsaDecrypt = new JSEncrypt();
    rsaDecrypt.setPrivateKey(privateKey);
    return rsaDecrypt.decrypt(encryptedKey);
  }

  // Generate a random symmetric key for AES encryption
  generateSymmetricKey(): string {
    return CryptoJS.lib.WordArray.random(32).toString();
  }

  // Encrypt a message using AES with a symmetric key
  encryptMessage(message: string, symmetricKey: string): string {
    return CryptoJS.AES.encrypt(message, symmetricKey).toString();
  }

  // Decrypt a message using AES with a symmetric key
  decryptMessage(encryptedMessage: string, symmetricKey: string): string {
    const bytes = CryptoJS.AES.decrypt(encryptedMessage, symmetricKey);
    return bytes.toString(CryptoJS.enc.Utf8);
  }
}