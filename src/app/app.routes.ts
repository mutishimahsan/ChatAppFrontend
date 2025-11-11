import { Routes } from '@angular/router';
import { UserComponent } from './user/user.component';
import { RegisterComponent } from './user/register/register.component';
import { LoginComponent } from './user/login/login.component';
import { HomeComponent } from './home/home.component';
import { authGuard } from './auth/auth.guard';
import { ForbiddenComponent } from './forbidden/forbidden.component';
import { ForgotComponent } from './user/forgot/forgot.component';
import { ResetPasswordComponent } from './user/reset-password/reset-password.component';

export const routes: Routes = [
    {path: '', redirectTo:'/user/login', pathMatch: 'full'},
    {
        path: 'user', component: UserComponent,
        children: [
            {path: 'register', component: RegisterComponent},
            {path: 'login', component: LoginComponent},
            {path: 'forgot-password', component: ForgotComponent},
            {path: 'reset-password', component: ResetPasswordComponent},
        ]
    },
    {path: 'home', component: HomeComponent, canActivate: [authGuard]},
    {path: 'forbidden', component: ForbiddenComponent},
];
