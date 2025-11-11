import { Component } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { UserService } from '../../service/user.service';
import { ToastrService } from 'ngx-toastr';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { EncryptionService } from '../../service/encryption.service';
import * as CryptoJS from 'crypto-js';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [ReactiveFormsModule, CommonModule, RouterLink],
  templateUrl: './register.component.html',
  styleUrl: './register.component.css'
})
export class RegisterComponent {

  constructor(
    public service: UserService, 
    private toastr: ToastrService, 
    private router: Router,
    private encryptionService: EncryptionService
  ) { }

  ngOnInit() {
    this.service.formModel.reset();
  }

  get emailControl() {
    return this.service.formModel.get('Email');
  }

  get passwordGroup() {
    return this.service.formModel.get('Passwords') as FormGroup;
  }
  get password() {
    return this.passwordGroup?.get('Password');
  }
  get confirmPassword() {
    return this.passwordGroup?.get('ConfirmPassword');
  }

  onSubmit() {
    // 1. Generate Key Pair
    const { publicKey, privateKey } = this.encryptionService.generateKeys();
    const password = this.service.formModel.value.Passwords.Password;

    if (!password) {
        this.toastr.error('Password is required to secure your keys.');
        return;
    }

    // 2. Encrypt the private key with the user's password
    const encryptedPrivateKey = CryptoJS.AES.encrypt(privateKey, password).toString();

    // 3. Update the registration body in the service
    const registrationData = {
      Email: this.service.formModel.value.Email,
      FirstName: this.service.formModel.value.FirstName,
      LastName: this.service.formModel.value.LastName,
      Password: password,
      PublicKey: publicKey,
      EncryptedPrivateKey: encryptedPrivateKey // Pass the encrypted key
    };

    // 4. Call the register method (you'll need to update the service method)
    this.service.register(registrationData).subscribe(
      (res: any) => {
        if (res.succeeded) {
          // For this first session, also store the raw key in local storage
          this.encryptionService.storePrivateKey(privateKey);
          this.service.formModel.reset();
          this.toastr.success('New user created!', 'Registration successful.');
          this.router.navigateByUrl('/user/login');
        } else {
          res.errors.forEach((element: any) => {
            switch (element.code) {
              case 'DuplicateUserName':
                this.toastr.error('Username is already taken', 'Registration failed.');
                break;

              default:
                this.toastr.error(element.description, 'Registration failed.');
                break;
            }
          });
        }
      },
      err => {
        console.error('Registration error:', err);
        this.toastr.error('Something went wrong.', 'Registration failed.');
      }
    );
  }
}
