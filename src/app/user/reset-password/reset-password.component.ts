import { Component } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { UserService } from '../../service/user.service';
import { ToastrService } from 'ngx-toastr';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [FormsModule, RouterLink, CommonModule],
  templateUrl: './reset-password.component.html',
  styleUrl: './reset-password.component.css'
})
export class ResetPasswordComponent {
  email = '';
  token = '';
  newPassword = '';
  confirmPassword = '';
  message: string = '';

  constructor(
    private route: ActivatedRoute,
    private userService: UserService,
    private toastr: ToastrService,
    private router: Router
  ) { }

  ngOnInit(): void {
    this.token = sessionStorage.getItem('resetToken') || '';
    this.email = sessionStorage.getItem('resetEmail') || '';

    if (!this.token || !this.email) {
      this.message = 'Invalid or expired reset link.';
      setTimeout(() => this.router.navigate(['/user/forgot-password']), 3000);
    }
  }

  onSubmit() {
    if (this.newPassword !== this.confirmPassword) {
      this.toastr.error("Passwords do not match");
      return;
    }

    const body = {
      email: this.email,
      token: this.token,
      newPassword: this.newPassword,
      confirmPassword: this.confirmPassword
    };

    this.userService.resetPassword(body).subscribe({
      next: () => {
        this.toastr.success("Password reset successful");
        setTimeout(() => this.router.navigate(['/user/login']), 2000);
      },
      error: err => {
        this.message = err?.error?.message || 'Reset failed. Please try again.';
      }
    });
  }
}
