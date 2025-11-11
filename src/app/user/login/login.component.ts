import { Component } from '@angular/core';
import { FormsModule, NgForm, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { UserService } from '../../service/user.service';
import { ToastrService } from 'ngx-toastr';
import * as CryptoJS from 'crypto-js';
import { EncryptionService } from '../../service/encryption.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, FormsModule, RouterLink],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css'
})
export class LoginComponent {
  formModel = {
    email: '',
    password: ''
  }

  constructor(private router: Router, 
    private service: UserService, 
    private toastr: ToastrService,
    private encryptionService: EncryptionService
  ) {}

  ngOnInit() {
    if (localStorage.getItem('token') != null)
      this.router.navigateByUrl('/home');
  }

  onSubmit(form: NgForm)
  {
    this.service.login(form.value).subscribe(
      (res: any) => {
        // --- KEY DECRYPTION LOGIC ---
        if (res.user && res.user.encryptedPrivateKey) {
            try {
                const password = this.formModel.password;
                const bytes = CryptoJS.AES.decrypt(res.user.encryptedPrivateKey, password);
                const privateKey = bytes.toString(CryptoJS.enc.Utf8);

                if (privateKey) {
                    // Success! Store the token and user details
                    localStorage.setItem('token', res.token);
                    localStorage.setItem('login-user', JSON.stringify(res.user));
                    
                    // CRITICAL: Store the decrypted private key for this session
                    this.encryptionService.storePrivateKey(privateKey);

                    // Now navigate to home
                    this.router.navigateByUrl('/home');
                } else {
                    // This happens if the password is correct but decryption yields an empty string (bad key)
                    this.toastr.error('Could not decrypt your key profile. Please contact support.', 'Login Failed');
                }
            } catch (error) {
                console.error("Decryption error:", error);
                this.toastr.error('A critical error occurred with your security key.', 'Login Failed');
            }
        } else {
            // This case handles users registered before the key system was in place
            this.toastr.error('Your security profile is incomplete. Cannot log in.', 'Login Failed');
        }
      },
      err => {
        if (err.status == 400)
          this.toastr.error('Incorrect Email.', 'Authentication failed.');
        else
          console.log(err);
      }
    )
  }
}
