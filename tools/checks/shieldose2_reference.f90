program shieldose2_reference
  implicit none
  integer, parameter :: ns = 5
  real(8) :: z(71), p(301), e(301), flux(301), s(71,3), t(71,3), x(71,3), b(71,3), d(71,3), duration
  integer :: material, mode, scenario, i, k, nsol, nprot, nelec, nd
  flux(:ns) = [1d8,1d7,1d6,1d5,1d4]
  do scenario=1,6
    z(:24) = [0.0001d0,0.001d0,0.005d0,0.01d0,0.02d0,0.05d0,0.1d0,0.2d0,0.5d0,1d0, &
              2d0,3d0,5d0,7d0,10d0,12d0,15d0,20d0,25d0,30d0,35d0,40d0,45d0,50d0]
    nd = 24
    p(:ns) = [0.1d0,1d0,10d0,50d0,100d0]
    e(:ns) = [0.01d0,0.1d0,0.5d0,2d0,10d0]
    if (scenario==4) e(:ns) = [0.005d0,0.01d0,0.025d0,0.05d0,0.1d0]
    if (scenario==5) then
      p(:ns) = [0.01d0,0.1d0,20d0,2000d0,10000d0]
      e(:ns) = [0.005d0,0.05d0,2d0,20d0,50d0]
    end if
    if (scenario==6) then
      z(:5) = [5d0,7d0,15d0,25d0,50d0]
      nd = 5
    end if
    duration = merge(1d0,4d0,scenario<=4)
    nsol = merge(ns,0,scenario==1 .or. scenario==5)
    nprot = merge(ns,0,scenario==2 .or. scenario==5)
    nelec = merge(ns,0,scenario>=3)
    do mode=1,3
      do material=1,11
        call shieldose2(material,mode,nd,2,z,p(1),p(ns),p(1),p(ns),301,e(1),e(ns),301, &
             nsol,nprot,nelec,1d0,duration,p,flux,p,flux,e,flux,s,t,x,b,d)
        do k=1,3
          do i=1,nd
            write(*,'(6(es26.17e3,1x))') z(i),s(i,k),t(i,k),x(i,k),b(i,k),d(i,k)
          end do
        end do
      end do
    end do
  end do
end program
