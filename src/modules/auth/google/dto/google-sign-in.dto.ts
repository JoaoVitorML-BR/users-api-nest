import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class GoogleSignInDto {
  @ApiProperty({
    example: 'eyJhbGciOiJSUzI1NiIsImtpZCI6...',
    description:
      'ID Token obtained from Google Identity Services SDK on the frontend.',
  })
  @IsString()
  @IsNotEmpty({ message: 'idToken is required' })
  idToken: string;
}
