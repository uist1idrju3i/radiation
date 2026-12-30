program shieldose2_tables
  implicit none
  real(8) :: ep(133),rp(133),tepn(30),fepn(30),tp(49),zrp(51),dalp(49,51),dratp(49,51)
  real(8) :: ee(81),re(81),ye(81),te(14),ar(14),rs(14),bs(34),zre(51),zs(37),zb(47)
  real(8) :: dale(14,34),dalb(14,37),drate(14,51,2),dratb(14,47,2)
  common /sd2proTab/ ep,rp,tepn,fepn,tp,zrp,dalp,dratp
  common /sd2elbrTab/ ee,re,ye,te,ar,rs,bs,zre,zs,zb,dale,dalb,drate,dratb
  character(81) :: tag
  character(4096) :: path
  integer :: material, attenuation, file
  call get_command_argument(1,path)
  open(newunit=file,file=trim(path),status='replace',access='stream',form='unformatted',convert='little_endian')
  call protbas2(1,1,tag)
  write(file) ep,rp,tepn(:28),fepn(:28),tp,zrp
  do attenuation=1,2
    call protbas2(attenuation,1,tag)
    write(file) dalp
  end do
  do material=1,11
    call protbas2(1,material,tag)
    write(file) dratp
  end do
  call elbrbas2(1,tag)
  write(file) ee,re,ye,te,ar,rs,bs,zre,zs,zb,dale,dalb
  do material=1,11
    call elbrbas2(material,tag)
    write(file) drate,dratb
  end do
  close(file)
end program
