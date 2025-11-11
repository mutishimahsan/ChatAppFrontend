import { Component } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { UserService } from '../../service/user.service';
import { ToastrService } from 'ngx-toastr';
import { Router, RouterLink } from '@angular/router';

@Component({
  selector: 'app-forgot',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './forgot.component.html',
  styleUrl: './forgot.component.css'
})
export class ForgotComponent {
  email: string = '';

  constructor(private userService: UserService, private toastr: ToastrService, private router: Router) { }

  onSubmit(form: NgForm) {

    if (form.invalid) return;

    this.userService.forgotPassword(this.email).subscribe({
      next: (response: any) => {
        if (response.token) {
          sessionStorage.setItem('resetToken', response.token);
          sessionStorage.setItem('resetEmail', this.email);
          this.router.navigate(['/user/reset-password']);
        } else {
          this.toastr.error('No token received. Try again.');
        }
      },
      error: (err) => {
        console.error(err);
        this.toastr.error('Something went wrong. Try again later.');
      }
    });
  }
}
