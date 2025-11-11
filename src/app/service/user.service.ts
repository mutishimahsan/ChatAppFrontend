import { Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';

@Injectable({
  providedIn: 'root'
})
export class UserService {
  readonly BaseUrl = environment.apiBaseUrl;
  formModel: FormGroup;
  message: any;
  errorMessage: any;

  constructor(private fb: FormBuilder, private http: HttpClient) {
    this.formModel = this.fb.group({
      Email: ['', [Validators.email, Validators.required]],
      FirstName: ['', Validators.required],
      LastName: ['', Validators.required],
      Passwords: this.fb.group({
        Password: ['', [Validators.required, Validators.minLength(6)]],
        ConfirmPassword: ['', Validators.required]
      }, { validator: this.comparePasswords })
    });
  }

  comparePasswords(fb: FormGroup) {
    const confirmPasswordCtrl = fb.get('ConfirmPassword');
    if (confirmPasswordCtrl?.errors == null || 'passwordMismatch' in confirmPasswordCtrl.errors) {
      if (fb.get('Password')?.value !== confirmPasswordCtrl?.value) {
        confirmPasswordCtrl?.setErrors({ passwordMismatch: true });
      } else {
        confirmPasswordCtrl?.setErrors(null);
      }
    }
  }

  register(body: any) {
    return this.http.post(`${this.BaseUrl}/account/Register`, body);
  }

  login(formData: any) {
    return this.http.post(`${this.BaseUrl}/account/Login`, formData);
  }

  forgotPassword(email: string) {
    return this.http.post<any>(`${this.BaseUrl}/account/forgot-password`, { email });
  }

  resetPassword(data: { email: string, token: string, newPassword: string }) {
    return this.http.post(`${this.BaseUrl}/account/reset-password`, data);
  }

  validateResetToken(data: { email: string, token: string }) {
    return this.http.post(`${this.BaseUrl}/account/validate-reset-token`, data);
  }

  getAll() {
    return this.http.get(`${this.BaseUrl}/account`);
  }
}
